import AppKit
import ApplicationServices
import Carbon
import Foundation

// This observer is instantiated only in the selected input helper. The
// program and screen allowlists come from a signed local grant. No title,
// filename, field value or native identity goes back through the pipe.
private struct ApprovedWindow {
    let app: String
    let process: NSRunningApplication
    let window: AXUIElement
    let slot: Int
    let id: String
    var record: [String:Any] { ["app":app,"display":slot,"windowId":id] }
}
private struct ApprovedFocus {
    let window: ApprovedWindow
    let element: AXUIElement
    let role: String
    let canType: Bool
    let multiline: Bool
    let id = UUID().uuidString
    let created = ProcessInfo.processInfo.systemUptime
}
final class FocusObserver {
    private var focus: ApprovedFocus?
    private var remembered = [String:ApprovedWindow]()
    private let programs = [
        "com.apple.finder":"finder","com.apple.TextEdit":"textedit",
        "com.apple.Safari":"safari","com.google.Chrome":"chrome","com.microsoft.VSCode":"code"
    ]
    private let denied: [String:Any] = ["error":"focus"]
    private func recent(_ p: Packet) -> Bool {
        guard let deadline=p.until else { return false }
        let delta=Double(deadline)-Date().timeIntervalSince1970*1000
        return delta>0 && delta<=2000
    }
    func clear() { focus=nil; remembered.removeAll() }
    private func approved(_ app: NSRunningApplication,_ p: Packet) -> String? {
        guard recent(p),!app.isTerminated,let bundle=app.bundleIdentifier,let family=programs[bundle],
              p.apps?.contains(family)==true, let path=app.bundleURL?.resolvingSymlinksInPath().path,
              path.hasPrefix("/Applications/") || path.hasPrefix("/System/Applications/") ||
              path.hasPrefix("/System/Library/CoreServices/") ||
              path.hasPrefix("/System/Volumes/Preboot/Cryptexes/App/System/Applications/") else { return nil }
        return family
    }
    private func bounds(_ element: AXUIElement) -> CGRect? {
        guard let pos=attribute(element,kAXPositionAttribute),let dim=attribute(element,kAXSizeAttribute),
              CFGetTypeID(pos)==AXValueGetTypeID(),CFGetTypeID(dim)==AXValueGetTypeID() else {return nil}
        var point=CGPoint.zero,size=CGSize.zero
        guard AXValueGetValue(pos as! AXValue,.cgPoint,&point),
              AXValueGetValue(dim as! AXValue,.cgSize,&size),size.width>0,size.height>0 else {return nil}
        return CGRect(origin:point,size:size)
    }
    private func permittedSlot(_ rect: CGRect,_ p: Packet) -> Int? {
        guard let all=p.rects,all.count>0,all.count<=20,all.count%5==0 else {return nil}
        var slot:Int?
        for i in stride(from:0,to:all.count,by:5) {
            let display=CGRect(x:all[i+1],y:all[i+2],width:all[i+3],height:all[i+4])
            if display.contains(rect) {
                if slot != nil {return nil}
                slot=all[i]
            }
        }
        return slot
    }
    private func describe(_ win: AXUIElement,_ p: Packet) -> ApprovedWindow? {
        var pid:pid_t=0
        AXUIElementSetMessagingTimeout(win,0.1)
        guard AXUIElementGetPid(win,&pid) == .success,let app=NSRunningApplication(processIdentifier:pid),
              let family=approved(app,p),let rect=bounds(win),let slot=permittedSlot(rect,p),
              (attribute(win,kAXMinimizedAttribute) as? Bool) != true else {return nil}
        let id=remembered.values.first(where:{ $0.slot==slot && $0.app==family && CFEqual($0.window,win) })?.id ?? UUID().uuidString
        return ApprovedWindow(app:family,process:app,window:win,slot:slot,id:id)
    }
    private func active(_ p: Packet) -> ApprovedFocus? {
        guard !IsSecureEventInputEnabled(), recent(p),let app=NSWorkspace.shared.frontmostApplication,
              approved(app,p) != nil,let (win,_)=focusedWindow(),let w=describe(win,p),
              w.process.processIdentifier==app.processIdentifier else {return nil}
        let appElement=AXUIElementCreateApplication(app.processIdentifier)
        AXUIElementSetMessagingTimeout(appElement,0.12)
        guard let value=attribute(appElement,kAXFocusedUIElementAttribute),CFGetTypeID(value)==AXUIElementGetTypeID() else {return nil}
        let element=value as! AXUIElement
        AXUIElementSetMessagingTimeout(element,0.1)
        guard let role=attribute(element,kAXRoleAttribute) as? String,
              let parent=attribute(element,kAXWindowAttribute),CFGetTypeID(parent)==AXUIElementGetTypeID(),
              CFEqual(parent,win),let rect=bounds(element),permittedSlot(rect,p)==w.slot else {return nil}
        let subrole=attribute(element,kAXSubroleAttribute) as? String ?? ""
        guard subrole != "AXSecureTextField",!role.lowercased().contains("secure"),
              !subrole.lowercased().contains("secure"),
              attribute(element,"AXProtectedContent") as? Bool != true else {return nil}
        let editable=["AXTextField","AXTextArea","AXComboBox"].contains(role)
        var writable=DarwinBoolean(false)
        let canType=editable && AXUIElementIsAttributeSettable(element,kAXValueAttribute as CFString,&writable) == .success &&
            writable.boolValue && (attribute(element,kAXEnabledAttribute) as? Bool)==true
        let identity=(attribute(element,kAXIdentifierAttribute) as? String ?? "").lowercased()
        var kind=editable ? (role=="AXTextArea" ? "document":"edit"):"other"
        if editable && (["addressfield","smartsearchfield","omnibox","webbrowseraddressandsearchfield"].contains(identity)){
            kind="address"
        }else if editable && (subrole=="AXSearchField"||identity=="searchfield"){kind="search"}
        return ApprovedFocus(window:w,element:element,role:kind,canType:canType,
            multiline:canType && role=="AXTextArea" && w.app=="textedit")
    }
    private func same(_ item: ApprovedFocus,_ p: Packet) -> Bool {
        guard let other=active(p),other.window.slot==p.slot,other.role==item.role,other.canType==item.canType,
              other.window.app==item.window.app,CFEqual(other.window.window,item.window.window),
              CFEqual(other.element,item.element) else {return false}
        return recent(p) && !IsSecureEventInputEnabled()
    }
    private func windows(_ p: Packet) -> [String:Any] {
        remembered.removeAll()
        for app in NSWorkspace.shared.runningApplications {
            guard remembered.count<32,recent(p) else {break}
            guard approved(app,p) != nil else {continue}
            let ax=AXUIElementCreateApplication(app.processIdentifier)
            AXUIElementSetMessagingTimeout(ax,0.12)
            guard let list=attribute(ax,kAXWindowsAttribute) as? [AXUIElement] else {continue}
            for el in list.prefix(32) {
                if remembered.count>=32 {break}
                if let entry=describe(el,p) {remembered[entry.id]=entry}
            }
        }
        return ["windows":remembered.values.sorted{$0.slot<$1.slot}.map{$0.record}]
    }
    func perform(_ p: Packet,_ driver: Input) -> [String:Any] {
        guard !dryRun,recent(p),driver.keys.isEmpty,driver.buttons.isEmpty,
              !IsSecureEventInputEnabled(),AXIsProcessTrusted() else {return denied}
        if p.op=="windows" {return windows(p)}
        if p.op=="activate" {
            guard let entry=remembered[p.target ?? ""],let current=describe(entry.window,p),
                  current.id==entry.id,current.slot==p.slot,recent(p) else {return denied}
            focus=nil
            guard entry.process.activate(options:[]),AXUIElementPerformAction(entry.window,kAXRaiseAction as CFString) == .success,
                  let (win,_)=focusedWindow(),CFEqual(win,entry.window) else {return ["error":"unconfirmed"]}
            return ["activated":true]
        }
        if p.op=="inspect" {
            focus=nil
            guard let item=active(p) else {return denied}
            if remembered.count<32 {remembered[item.window.id]=item.window}
            var answer=item.window.record
            if item.window.slot==p.slot {
                focus=item
                answer["focusId"]=item.id
                answer["role"]=item.role
                answer["canType"]=item.canType
                answer["multiline"]=item.multiline
            }
            return answer
        }
        guard let item=focus,p.target==item.id,ProcessInfo.processInfo.systemUptime-item.created<8 else {return denied}
        focus=nil
        guard same(item,p) else {return denied}
        do {
            if p.op=="send_text" {
                guard item.canType,let text=p.text,(1...4096).contains(text.utf16.count),
                      item.multiline || !text.contains(where:{$0.isNewline}) else {return denied}
                try driver.text(text,guarded:{if !self.same(item,p){throw InputFailure.focus}})
                if p.verify==true && item.window.app=="textedit" {
                    Thread.sleep(forTimeInterval:0.08)
                    if same(item,p),let actual=attribute(item.element,kAXValueAttribute) as? String,same(item,p) {
                        return ["posted":true,"match":actual.utf16.elementsEqual(text.utf16)]
                    }
                }
            }else if p.op=="send_shortcut",let codes=p.codes,(1...3).contains(codes.count),
                     codes.allSatisfy({(0...126).contains($0)}) {
                guard p.combo != "browserAddress" || ["safari","chrome"].contains(item.window.app) else {return denied}
                for code in codes {try driver.key(code,true)}
                for code in codes.reversed(){try driver.key(code,false)}
            }else{return denied}
            return ["posted":true]
        }catch{
            try? driver.release()
            return ["error":"unconfirmed"]
        }
    }
}
