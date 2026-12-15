// Capture only our own generated window on a disposable hosted Mac, and
// only if this process already has Screen Recording. Never request access.
import AppKit
import ScreenCaptureKit
import CoreMedia
import CoreGraphics
import IOSurface
import Metal

final class Frames: NSObject, SCStreamOutput, SCStreamDelegate {
    var count=0
    var lived=0
    var surface=false
    var first=0.0
    var last=0.0
    var gaps=[Double]()
    let lock=NSLock()
    func stream(_ stream:SCStream,didOutputSampleBuffer sample:CMSampleBuffer,of type:SCStreamOutputType){
        guard type == .screen,sample.isValid,let pixels=sample.imageBuffer,
              let entries=CMSampleBufferGetSampleAttachmentsArray(sample,createIfNecessary:false) as? [[SCStreamFrameInfo:Any]],
              let raw=entries.first?[.status] as? Int, let status=SCFrameStatus(rawValue:raw) else{return}
        lock.lock();defer{lock.unlock()}
        count+=1
        if status != .complete{return}
        surface=surface || CVPixelBufferGetIOSurface(pixels) != nil
        let now=sample.presentationTimeStamp.seconds
        if lived==0 {first=now} else {gaps.append((now-last)*1000)}
        lived+=1
        last=now
    }
    func report()->[String:Any] {
        lock.lock();defer{lock.unlock()}
        let sorted=gaps.sorted()
        func p(_ x:Double)->Double{sorted.isEmpty ? -1 : sorted[max(0,Int(ceil(Double(sorted.count)*x))-1)]}
        return ["complete":lived,"callbacks":count,"surface":surface,"fps":last>first ? Double(lived-1)/(last-first) : 0,
            "p50":p(0.5),"p95":p(0.95),"p99":p(0.99)]
    }
}
func output(_ value:[String:Any]){
    if let data=try? JSONSerialization.data(withJSONObject:value,options:[.sortedKeys]) {
        print(String(decoding:data,as:UTF8.self))
    }
}
@main struct Run {
    @MainActor static func main() async {
        let env=ProcessInfo.processInfo.environment
        guard env["GITHUB_ACTIONS"]=="true",env["RUNNER_ENVIRONMENT"]=="github-hosted" else {
            output(["skipped":"requires hosted runner"]);return
        }
        guard CGPreflightScreenCaptureAccess() else{
            output(["skipped":"screen permission unavailable","permissionRequested":false]);return
        }
        let app=NSApplication.shared
        app.setActivationPolicy(.accessory)
        let rect=NSRect(x:60,y:70,width:780,height:480)
        let window=NSWindow(contentRect:rect,styleMask:.titled,backing:.buffered,defer:false)
        window.title="LumaDesk isolated workload"
        window.orderFrontRegardless()
        let field=NSTextField(labelWithString:"Frame")
        field.frame=NSRect(x:30,y:100,width:720,height:250)
        field.font=NSFont.monospacedSystemFont(ofSize:26,weight:.medium)
        window.contentView?.addSubview(field)
        do {
            try await Task.sleep(nanoseconds:400000000)
            let items=try await SCShareableContent.excludingDesktopWindows(true,onScreenWindowsOnly:true)
            guard let own=items.windows.first(where:{$0.windowID==CGWindowID(window.windowNumber) &&
                $0.owningApplication?.processID==ProcessInfo.processInfo.processIdentifier})else{
                output(["skipped":"own window inaccessible"]);return
            }
            for depth in [3,5,5,3] {
                let sampler=Frames(),config=SCStreamConfiguration()
                config.width=1560;config.height=960;config.capturesAudio=false;config.showsCursor=false
                config.minimumFrameInterval=CMTime(value:1,timescale:60)
                config.queueDepth=depth
                let stream=SCStream(filter:SCContentFilter(desktopIndependentWindow:own),configuration:config,delegate:sampler)
                try stream.addStreamOutput(sampler,type:.screen,sampleHandlerQueue:DispatchQueue(label:"ld-bench"))
                try await stream.startCapture()
                for i in 0..<180 {
                    field.stringValue="LumaDesk  \nSynthetic scrolling   \(i)"
                    field.frame.origin.x=CGFloat(10+(i%80))
                    window.displayIfNeeded()
                    try await Task.sleep(nanoseconds:16666667)
                }
                try await stream.stopCapture()
                output(["method":"ScreenCaptureKit-own-window","depth":depth,"metrics":sampler.report()])
            }
        }catch{output(["failed":true,"status":(error as NSError).code])}
        window.orderOut(nil)
    }
}
