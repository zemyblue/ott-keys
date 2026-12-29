// 영상 화면으로 넘어간 뒤, 직전에 쓰던 앱으로 포커스를 돌려주는 도우미(네이티브 메시징 호스트).
// 하트를 누를 때만 켜졌다가 끝난다. 앱 이름을 정해 두지 않고, 입력을 읽지 않으므로 권한도 필요 없다.
// 리모컨 도우미와 나눈 이유: 그쪽을 다시 빌드하면 입력 모니터링 권한을 다시 허용해야 한다.
import AppKit

let chromeSeconds = 1.5   // 크롬이 앞에 오기를 기다리는 최대 시간
let settleSeconds = 1.2   // 스페이스가 넘어가는 동안 지켜보는 시간
let askAgainSeconds = 0.15 // 돌려 달라고 한 것이 처리되는 동안은 다시 하지 않는다

enum Ask: String { case remember, shown }
enum Reply: String { case remembered, restored, stay, restoreWindow = "restore-window" }

struct Request: Decodable {
  struct Point: Decodable { let x: Double; let y: Double }
  let type: String
  let video: Point?    // 영상 창의 가운데
  let previous: Point? // 직전에 크롬에서 일하던 창의 가운데
}

func read() -> Request? {
  let input = FileHandle.standardInput
  guard let head = try? input.read(upToCount: 4), head.count == 4 else { return nil }
  let length = head.withUnsafeBytes { Int($0.loadUnaligned(as: UInt32.self)) }
  guard length < 65536, let body = try? input.read(upToCount: length) else { return nil }
  return try? JSONDecoder().decode(Request.self, from: body)
}

func send(_ reply: Reply) {
  guard let body = try? JSONSerialization.data(withJSONObject: ["type": reply.rawValue]) else { return }
  var length = UInt32(body.count)
  FileHandle.standardOutput.write(Data(bytes: &length, count: 4) + body)
}

func display(at point: CGPoint) -> CGDirectDisplayID? {
  var id = CGDirectDisplayID()
  var count: UInt32 = 0
  return CGGetDisplaysWithPoint(point, 1, &id, &count) == .success && count > 0 ? id : nil
}

/// 그 앱의 맨 앞 창이 있는 모니터.
func display(ofFrontWindow pid: pid_t) -> CGDirectDisplayID? {
  let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
  for window in list where window[kCGWindowOwnerPID as String] as? pid_t == pid && window[kCGWindowLayer as String] as? Int == 0 {
    guard let dictionary = window[kCGWindowBounds as String] as? NSDictionary,
          let bounds = CGRect(dictionaryRepresentation: dictionary) else { continue }
    return display(at: CGPoint(x: bounds.midX, y: bounds.midY))
  }
  return nil
}

/// RunLoop을 돌려야 NSWorkspace가 앞에 있는 앱이 바뀐 것을 안다.
func frontPid() -> pid_t? {
  RunLoop.current.run(until: Date().addingTimeInterval(0.01))
  return NSWorkspace.shared.frontmostApplication?.processIdentifier
}

/// start 뒤에 마우스를 눌렀나. 그러면 사용자가 직접 고른 것이므로 더 옮기지 않는다. 언제 눌렸는지만 보므로 권한이 필요 없다.
func clicked(since start: Date) -> Bool {
  [CGEventType.leftMouseDown, .rightMouseDown].contains {
    CGEventSource.secondsSinceLastEventType(.hidSystemState, eventType: $0) < Date().timeIntervalSince(start)
  }
}

/// 뒤에 있는 프로그램의 activate()는 macOS가 무시한다(2026-12-29 측정). 그래서 앱 열기로 앞에 오게 한다.
/// 스페이스가 다 넘어가면 크롬이 한 번 더 앞으로 나오므로(약 0.5초 뒤) 그때까지 지켜보고 다시 돌려준다.
/// 그사이 사용자가 다른 앱으로 옮겼으면 그 앱으로 돌려준다.
func restore(_ previous: NSRunningApplication) -> Bool {
  var app = previous
  let chrome = getppid()
  let start = Date()
  while frontPid() != chrome && Date().timeIntervalSince(start) < chromeSeconds {}
  let until = Date().addingTimeInterval(settleSeconds)
  var asked = Date.distantPast
  while Date() < until && !clicked(since: start) {
    guard frontPid() == chrome else {
      app = NSWorkspace.shared.frontmostApplication ?? app
      continue
    }
    guard Date().timeIntervalSince(asked) > askAgainSeconds, let url = app.bundleURL else { continue }
    asked = Date()
    NSWorkspace.shared.openApplication(at: url, configuration: NSWorkspace.OpenConfiguration())
  }
  return frontPid() == app.processIdentifier
}

guard let first = read(), Ask(rawValue: first.type) == .remember else { exit(1) }
let app = NSWorkspace.shared.frontmostApplication
let isChrome = app?.processIdentifier == getppid()
let appDisplay = app.flatMap { display(ofFrontWindow: $0.processIdentifier) }
send(.remembered)

guard let second = read(), Ask(rawValue: second.type) == .shown, let video = second.video else { exit(0) }
let videoDisplay = display(at: CGPoint(x: video.x, y: video.y))
let workDisplay = isChrome ? second.previous.flatMap { display(at: CGPoint(x: $0.x, y: $0.y)) } : appDisplay
// 같은 모니터면 돌려주지 않는다. 돌려주면 방금 넘어간 화면이 되돌아온다. 창이 없는 앱도 그대로 둔다(열면 새 창이 생긴다).
if let videoDisplay, let workDisplay, let app, videoDisplay != workDisplay {
  if isChrome {
    send(.restoreWindow)
  } else {
    send(restore(app) ? .restored : .stay)
  }
} else {
  send(.stay)
}
