'use strict'

// Display-only text and artwork. Device type is selected by the owner,
// never inferred from a name, resolution, or network identifier.
const DeviceView=(()=>{
  const strings={
    clipboardGrant:['Clipboard','剪贴板'],clipboardAutomatic:[' · sync allowed',' · 允许持续同步'],
    mine:['My devices','我的设备'],computers:['Computers','已配对电脑'],favorites:['Pinned','已置顶'],
    add:['Add device','添加设备'],pair:['Pair a computer','配对新电脑'],temporary:['Temporary assistance','临时远程协助'],
    connectionPath:['Signaling','配对网络'],permissions:['Permissions','当前权限'],connectionState:['Availability','设备状态'],
    deviceDiag:['Network & access','网络与授权诊断'],
    oneTime:['Use invitation','使用临时邀请'],moreOffline:['Waiting for a verified reply','等待已验证的响应'],
    thisSide:['Paused on this computer','本机已暂停'],otherSide:['Paused by the other owner','对方已暂停'],
    noResponse:['No fresh response yet. The last known state is shown.','尚未收到新回应，保留上次状态。'],
    linkInfo:['Last session diagnostics','上次连接诊断'],
    needsHost:['The other owner must allow a connection in at least one direction.','双方至少需要选择一个连接方向。'],
    existing:['Connected','已连接'],localGrant:['Granted here','本机授权'],snapshot:['Check now','立即检查'],
    tempHelp:['An invitation grants access once. Approval is required on the other computer.','使用一次性邀请，每次连接都由被控端确认。'],
    custom:['Custom','自定义'],byName:['Name','按名称'],byStatus:['Online','在线优先'],byTime:['Recent','最近连接'],
    sort:['Sort devices','设备排序'],list:['Compact list','紧凑列表'],grid:['Grid view','网格视图'],search:['Search devices','搜索设备'],
    noDevices:['No devices match this search.','没有匹配的设备。'],noAccess:['No incoming access','不允许连接'],
    manage:['Device & permissions','设备与授权'],more:['Manage','管理设备'],connect:['Connect','连接'],switch:['Switch to','切换到'],
    retry:['Retry','重新连接'],stop:['Disconnect','断开连接'],details:['Details','查看详情'],
    close:['Close','关闭'],cancel:['Cancel','取消'],save:['Save','保存'],saved:['Saved','已保存'],
    alias:['Display name','显示名称'],appearance:['Device icon','设备图标'],computer:['Computer','通用电脑'],
    desktop:['Desktop PC','台式机'],notebook:['Laptop','笔记本'],pin:['Pin','置顶'],unpin:['Unpin','取消置顶'],
    up:['Move up','上移'],down:['Move down','下移'],pause:['Pause access','暂停授权'],resume:['Resume access','恢复授权'],
    unpair:['Unpair','解除配对'],remove:['Remove','移除设备'],rePair:['Pair again','重新配对'],recheck:['Check again','重新检测'],
    checking:['Checking availability…','正在重新检测…'],network:['Network settings','网络设置'],agentDial:['Connect as agent','智能体连接'],
    settings:['Settings','设置'],background:['Stay online when the window closes','关闭窗口后保持在线'],
    backgroundTip:['Keep a visible tray or menu bar icon. Choose Quit to stop. Closing a session still disconnects.','保留可见的托盘或菜单栏图标。选择退出即可离线。关闭会话窗口仍会断开。'],
    login:['Open LumaDesk when I sign in','登录系统后启动 LumaDesk'],
    loginTip:['Starts the app after system sign-in. It cannot sign in or unlock your computer.','仅在登录系统后启动应用，不能登录或解锁电脑。'],
    loginBlocked:['Available in the installed app only.','此项只在已安装的应用中提供。'],
    cleanup:['Access revoked. System credential cleanup will retry on launch.','授权已撤销。系统凭据尚未清理，将在下次启动时重试。'],
    removed:['Device removed','设备已移除'],
    localIdentity:['This computer’s fingerprint','本机身份指纹'],
    noIdentity:['Created only after both owners confirm pairing.','双方机主确认配对后才会保存身份。'],
    intro:['Share a private five-minute link or paste one from your other computer. Check both identities and access before pairing.','创建五分钟有效的私密链接，或粘贴另一台电脑的配对链接。两端都要核对身份和权限。'],
    create:['Create pairing link','创建配对链接'],paste:['Pairing link from another computer','另一台电脑的配对链接'],
    continue:['Continue','继续'],invalidLink:['Use a valid device pairing link.','请粘贴有效的设备配对链接。'],
    instead:['Pair devices instead','改为长期配对'],myName:['This computer’s name','本机显示名称'],
    give:['Allow this computer to be accessed','允许对方连接本机'],
    direction:['You can connect to the other computer only if its owner grants access.','能否连接对方电脑，由对方单独授权。'],
    shareOff:['Incoming access is off. This computer can initiate connections only.','本机不开放访问，只能发起连接。'],
    allowed:['Displays to share','允许共享的屏幕'],identify:['Identify','识别显示器'],
    warning:['Allow this computer to connect in future without asking again. Pause or revoke access anytime in My devices.','允许这台电脑以后直接连接，无需每次重新确认。你可以随时在设备管理中暂停或撤销权限。'],
    keyboard:['Allow keyboard and mouse','允许键盘与鼠标'],keyboardHint:['Keys affect the focused app. File access requires control.','键盘会作用于当前聚焦的应用。文件权限需先允许控制。'],
    agent:['Allow independent agent connections','允许独立智能体连接'],
    find:['Allow file search in a chosen folder','允许在指定文件夹里查找文件'],
    choose:['Choose a new folder','重新选择共享文件夹'],transfer:['Allow sending and receiving files','允许文件收发'],
    fileHint:['This folder stays shared for future sessions. No other folder is retained.','本次新选的目录会用于以后连接。不会沿用临时会话的目录。'],
    setup:['Choose what the other computer may do here. The other owner sets the opposite direction.','选择对方可以在本机做什么。反向权限由另一台电脑的机主设置。'],
    review:['Review permissions','核对授权'],cancelPair:['Cancel pairing','取消配对'],confirm:['Confirm pairing','确认长期配对'],
    compare:['Check the same code, both fingerprints and both directions. Pairing does not start sharing.','请在两端核对数字、身份指纹和授权方向。配对后不会自动共享。'],
    compared:['I checked both computers, the code and all permissions','我已核对两台电脑、数字和全部授权范围'],
    checkCode:['Comparison code','配对核对码'],waitScope:['Waiting for the other owner to choose permissions…','等待对方选择授权范围…'],
    waitProof:['Waiting for the other owner to confirm…','等待对方机主确认…'],saving:['Saving device…','正在保存设备…'],
    success:['Paired. Select Connect to start a session.','已配对。点击“连接”才会开始会话。'],
    syncing:['Awaiting peer','等待对端确认'],
    syncHelp:['Saved locally. Waiting for the other computer to confirm its save. Access stays blocked.','已保存本机记录，等待对端确认保存。确认前不能连接。'],
    confirmed:['Device saved. Waiting for the other computer.','设备记录已保存，正在等待对端。'],
    canceled:['Canceled. No new access granted.','已取消，没有新增访问权限。'],
    lan:['Local network only','仅局域网'],public:['Signaling can see IPs, anonymous IDs and timing. STUN is used for calls.','信令服务可见 IP、匿名编号与连接时间。会话使用 STUN。'],
    owner:['This computer','本机'],peer:['Other computer','对方电脑'],toPeer:['You can access','本机可访问对方'],toLocal:['Can access this computer','对方可访问本机'],
    access:['Control','可控制'],view:['View only','仅查看'],incoming:['Incoming only','仅接受连接'],independent:['Agent','独立智能体'],
    searchFiles:['File search','文件查找'],sendFiles:['File transfer','文件收发'],none:['Not allowed','未授权'],display:['Display','屏幕'],
    on:['online','在线'],lastSeen:['Last online','最后在线'],lastSession:['Last connected','上次连接'],paired:['Paired','配对于'],never:['Never','暂无记录'],
    online:['Online','在线'],connected:['Connected','已连接'],connecting:['Connecting…','连接中'],offline:['Offline','离线'],busy:['In use','设备忙'],
    reconnecting:['Checking again…','正在重连'],unknown:['Unknown','状态未知'],asleep:['Asleep','设备休眠'],locked:['Locked','设备锁定'],
    paused:['Access paused','授权暂停'],permission:['Permission needed','需要授权'],changed:['Review displays','重新核对屏幕'],
    version:['Update required','版本不兼容'],service:['Service unavailable','信令服务不可用'],revoked:['Unpaired','已解除配对'],
    unavailable:['Unavailable','暂不可用'],localDown:['Network unavailable','本机网络不可用'],
    failed:['Could not connect','连接失败'],blocked:['Viewing unavailable. Check screen recording permission first.','暂时无法共享本机。请先检查录屏权限。'],
    tooMany:['Four computers are connected. Disconnect one to add another.','已连接四台电脑，请断开一台再添加。'],
    stopped:['Disconnected. Pairing retained.','会话已断开，配对关系保留。'],changing:['Saving…','正在保存…'],
    pairedHint:['Pairing link only. No screen sharing.','仅用于设备配对，不会开启屏幕共享。']
  }
  const failures={
    invalid:['Check the device name and selections.','请检查设备名称和选项。'],
    direction:['The other owner has not allowed this direction.','对方没有授予这个方向的访问权。'],
    permission:['Check screen recording, accessibility and the device’s approval.','请检查录屏、辅助功能和设备的访问授权。'],
    identity:['The device identity could not be verified. Pair again if the system was reinstalled.','设备身份无法核验。系统重装后请重新配对。'],
    display:['An approved display has changed. Review the displays and pair again.','获准的屏幕已改变，请重新核对并配对。'],
    service:['Cannot reach the signaling service. Device availability is unknown.','无法访问信令服务，设备在线状态未知。'],
    network:['Check this computer’s network. Device availability is unknown.','请检查本机网络，设备在线状态未知。'],
    duplicate:['Already paired. Manage this device or unpair it before pairing again.','设备已配对。可在设备详情中管理，或解除后重新配对。'],
    expired:['The request expired. Start a new one.','请求已过期，请重新发起。'],
    agent:['Independent agent access has not been authorized.','尚未授权独立智能体访问。'],
    consent:['Both owners must confirm the same code and permissions.','双方机主需要核对同一组数字和授权。'],
    vault:['Cannot unlock device credentials. Check the system credential store and your login account.','设备凭据无法解锁，请检查系统凭据保管和当前登录账号。'],
    limit:['Four active computers are already connected.','当前已连接四台电脑，请先断开一台。'],
    storage:['The device library could not be saved or verified. Access is blocked.','无法保存或核验设备库。已阻止设备连接。'],
    schema:['This library needs a newer client.','设备库需要更高版本的客户端。'],
    tray:['Unable to show the system tray. The window will remain visible.','无法显示托盘图标，将保留应用窗口。'],
    timeout:['Connection timed out. Check the network or configure TURN.','连接超时，请检查网络或配置 TURN 中继。'],
    offline:['The device is offline. Wait for it to reconnect.','设备离线，等待对端恢复。'],
    negotiation:['Video negotiation failed. Check the network and TURN settings.','视频协商失败，请检查网络和 TURN 设置。'],
    idleExpired:['The session ended after 30 minutes without input. Check file receipts before reconnecting.','30 分钟没有键鼠操作，会话已结束。重连后请先检查文件回执。'],
    sessionLimit:['The four-hour session limit was reached. Connect again when ready.','已达到四小时上限。如需继续，请重新连接。'],
    direct:['No direct route was found. Retry on the same network or configure a TURN relay.','没有找到可用的直连路径。请在同一网络重试，或配置 TURN 中继。'],
    unreachable:['No route was found with the configured relay. Check TURN access and credentials.','配置中继后仍未找到可用路径。请检查 TURN 连通性和凭据。'],
    interrupted:['The connection was interrupted. Select Connect to retry.','连接中断，点击连接重试。'],
    capture:['The host could not capture the authorized screen.','被控端无法采集获准的屏幕。'],
    picture:['The session opened but no picture arrived.','会话已建立，但没有收到画面。'],
    activation:['Check screen access and the emergency shortcut on the host.','请检查被控端的屏幕权限和急停快捷键。'],
    folder:['Choose a folder again. Its identity or permissions changed.','文件夹身份或权限已改变，请重新选择。'],
    scope:['Choose at least one direction and one to four displays for each shared computer.','请至少授权一个方向，每台共享电脑选一至四块屏幕。'],
    unavailable:['The operation could not finish. Check the device and try again.','操作未完成，请检查设备后重试。']
  }
  const text=(name,lang,fail=false)=>(fail?failures[name]||strings[name]||failures.unavailable:strings[name]||failures[name]||failures.unavailable)[lang==='zh'?1:0]
  function artwork(type){
    const ns='http://www.w3.org/2000/svg'
    const svg=document.createElementNS(ns,'svg')
    svg.setAttribute('viewBox','0 0 80 60')
    svg.setAttribute('class','deviceArt')
    svg.setAttribute('aria-hidden','true')
    const draw=(d,cls='case')=>{
      const p=document.createElementNS(ns,'path')
      p.setAttribute('d',d);p.setAttribute('class',cls)
      svg.append(p)
    }
    const notebook=['notebook','macbook'].includes(type)
    if(type==='mini'){
      draw('M11 27q0-4 6-6l35-6q5-1 9 2l10 8v12q0 4-6 5l-34 6q-5 1-9-2L11 38Z')
      draw('M11 26l11 8q4 3 9 2l36-6q8-2 2-6l-10-7q-3-2-8-1l-34 5q-8 2-6 5Z','trim')
      draw('M34 41l14-2m12-2h1','lit')
    }else if(notebook){
      draw('M12 10q0-4 4-4h48q4 0 4 4v32H12Z')
      draw('M16 10h48v28H16Z','glass')
      if(type==='macbook')draw('M35 9h10v2q0 2-2 2h-6q-2 0-2-2Z')
      draw('M12 42h56l9 8q0 3-5 3H8q-5 0-5-3Z','trim')
      draw('M4 50h72M33 43l2 2h10l2-2','crease')
    }else{
      draw('M34 39h12l2 11h7l3 3H22l3-3h7Z','trim')
      draw('M7 10q0-4 4-4h58q4 0 4 4v29q0 4-4 4H11q-4 0-4-4Z')
      draw(type==='imac'?'M10 9h60v27H10Z':'M10 9h60v30H10Z','glass')
      draw('M26 50h28','crease')
      if(type==='desktop'){
        draw('M57 20h13l5 3v29H57Z','trim')
        draw('M57 21h13v31H57Z')
        draw('M61 26h5m-5 4h5m-5 17h1','lit')
      }
    }
    if(type!=='mini'){
      draw('M24 15l18 10-8 2-3 8Z','cursor')
      draw('M45 15v7m-3.5-3.5h7','lit')
    }
    return svg
  }
  return Object.freeze({text,artwork})
})()
