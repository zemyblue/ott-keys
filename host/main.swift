// 크롬 확장이 켜고 끄는 도우미(네이티브 메시징 호스트). 리모컨을 독점해서 읽고 버튼 이름을 확장에 보낸다.
// 크롬이 표준 입력을 닫으면 끝난다. 표준 출력은 크롬과의 통신 전용이므로 사람이 볼 글은 표준 오류로 쓴다.
import CryptoKit
import Foundation
import IOKit.hid

enum State: String { case connected, disconnected, waiting, noPermission = "no-permission", openFailed = "open-failed" }

let retrySeconds = 0.5
let permissionSeconds = 60.0
let listOnly = CommandLine.arguments.contains("--list") // 사람이 확인할 때: 연결된 리모컨만 적고 끝낸다

func send(_ message: [String: String]) {
  guard let body = try? JSONSerialization.data(withJSONObject: message) else { return }
  var length = UInt32(body.count)
  FileHandle.standardOutput.write(Data(bytes: &length, count: 4) + body)
}

func send(state: State, remote: String = "") { send(["type": "state", "state": state.rawValue, "remote": remote]) }

func model(of device: IOHIDDevice) -> RemoteModel? {
  let get = { (key: String) in IOHIDDeviceGetProperty(device, key as CFString) }
  return RemoteModel.find(name: get(kIOHIDProductKey) as? String, vendor: get(kIOHIDVendorIDKey) as? Int,
                          product: get(kIOHIDProductIDKey) as? Int)
}

final class Remote {
  let device: IOHIDDevice
  let id: String
  var decoder: any Decoder
  private var failed = false

  init(_ device: IOHIDDevice, _ model: RemoteModel) {
    decoder = model.makeDecoder()
    self.device = device
    // 같은 제품 여러 개를 나누는 이름. 블루투스 주소를 그대로 내보내지 않는다.
    let serial = IOHIDDeviceGetProperty(device, kIOHIDSerialNumberKey as CFString) as? String ?? ""
    id = SHA256.hash(data: Data(serial.utf8)).prefix(3).map { String(format: "%02x", $0) }.joined()
  }

  private func waitForPermission() {
    DispatchQueue.main.asyncAfter(deadline: .now() + 1) { [self] in
      if IOHIDCheckAccess(kIOHIDRequestTypeListenEvent) == kIOHIDAccessTypeGranted { exit(1) }
      waitForPermission()
    }
  }

  func open() {
    let result = IOHIDDeviceOpen(device, IOOptionBits(kIOHIDOptionsTypeSeizeDevice))
    if result == kIOReturnNotPermitted {
      send(state: .noPermission, remote: id)
      // 바로 끝내면 허용 창이 뜨지 못한다. 사용자가 허용할 시간을 준 뒤 끝낸다.
      // 새 권한은 다시 켜야 적용될 수 있다. 확장이 1분 안에 다시 켠다.
      DispatchQueue.global().async { _ = IOHIDRequestAccess(kIOHIDRequestTypeListenEvent) }
      DispatchQueue.main.asyncAfter(deadline: .now() + permissionSeconds) { exit(1) }
      waitForPermission()
      return
    }
    guard result == kIOReturnSuccess else {
      // 막 연결됐거나 앞의 도우미가 아직 놓지 않은 때. 그동안 마우스처럼 동작하므로 바로 다시 해 본다.
      if !failed { send(state: .openFailed, remote: id) }
      failed = true
      DispatchQueue.main.asyncAfter(deadline: .now() + retrySeconds) { [weak self] in
        if let self, remotes[self.device] === self { self.open() }
      }
      return
    }
    failed = false
    IOHIDDeviceRegisterInputValueCallback(device, { context, _, _, value in
      let remote = Unmanaged<Remote>.fromOpaque(context!).takeUnretainedValue()
      let element = IOHIDValueGetElement(value)
      let usage = Usage(page: IOHIDElementGetUsagePage(element), id: IOHIDElementGetUsage(element))
      if let button = remote.decoder.feed(usage, IOHIDValueGetIntegerValue(value)) {
        send(["type": "button", "button": button.rawValue, "remote": remote.id])
      }
    }, Unmanaged.passUnretained(self).toOpaque())
    IOHIDDeviceScheduleWithRunLoop(device, CFRunLoopGetMain(), CFRunLoopMode.defaultMode.rawValue)
    send(state: .connected, remote: id)
  }
}

var remotes: [IOHIDDevice: Remote] = [:]

// 관리자는 연결과 끊김만 알려 준다. 여는 것은 이름까지 확인한 기기 하나씩이다.
let manager = IOHIDManagerCreate(kCFAllocatorDefault, IOOptionBits(kIOHIDOptionsTypeNone))
IOHIDManagerSetDeviceMatchingMultiple(manager, RemoteModel.all.map {
  [kIOHIDVendorIDKey: $0.vendor, kIOHIDProductIDKey: $0.product]
} as CFArray)

if listOnly {
  let devices = IOHIDManagerCopyDevices(manager) as? Set<IOHIDDevice> ?? []
  for device in devices {
    if let model = model(of: device) { print(model.name, Remote(device, model).id) }
  }
  exit(0)
}

IOHIDManagerRegisterDeviceMatchingCallback(manager, { _, _, _, device in
  guard let model = model(of: device), remotes[device] == nil else { return }
  let remote = Remote(device, model)
  remotes[device] = remote
  remote.open()
}, nil)
IOHIDManagerRegisterDeviceRemovalCallback(manager, { _, _, _, device in
  if let remote = remotes.removeValue(forKey: device) { send(state: .disconnected, remote: remote.id) }
}, nil)
IOHIDManagerScheduleWithRunLoop(manager, CFRunLoopGetMain(), CFRunLoopMode.defaultMode.rawValue)

FileHandle.standardInput.readabilityHandler = { if $0.availableData.isEmpty { exit(0) } }
send(state: .waiting)
CFRunLoopRun()
