// 새 리모컨이 버튼마다 무슨 신호를 보내는지 재는 도구. 고른 기기 하나만 연다.
//   swiftc -O tools/hid-listen.swift -o /tmp/hid-listen
//   /tmp/hid-listen                                   외부 기기 목록 (열지 않음)
//   /tmp/hid-listen Beauty-R1 0x05AC 0x022C 60        그 기기의 신호를 60초 동안 적기
// 이름(Product)만으로 찾으면 macOS가 거르지 않고 모든 기기를 연다(2026-12-29 확인). 번호로 찾고 이름을 다시 본다.
// 듣는 동안 그 기기를 독점(seize)해서 커서가 움직이거나 클릭되지 않는다.
import Foundation
import IOKit.hid

setvbuf(stdout, nil, _IOLBF, 0)
let args = CommandLine.arguments
let manager = IOHIDManagerCreate(kCFAllocatorDefault, IOOptionBits(kIOHIDOptionsTypeNone))
func text(_ device: IOHIDDevice, _ key: String) -> String? { IOHIDDeviceGetProperty(device, key as CFString) as? String }
func number(_ device: IOHIDDevice, _ key: String) -> Int { IOHIDDeviceGetProperty(device, key as CFString) as? Int ?? 0 }
func parse(_ hex: String) -> Int? { Int(hex.replacingOccurrences(of: "0x", with: ""), radix: 16) }

guard args.count >= 4, let vendor = parse(args[2]), let product = parse(args[3]) else {
  IOHIDManagerSetDeviceMatching(manager, nil)
  for device in IOHIDManagerCopyDevices(manager) as? Set<IOHIDDevice> ?? [] {
    guard let bus = text(device, kIOHIDTransportKey), bus.hasPrefix("Bluetooth") || bus == "USB" else { continue }
    print(String(format: "%@  0x%04X 0x%04X  (%@)", text(device, kIOHIDProductKey) ?? "이름 없음",
                 number(device, kIOHIDVendorIDKey), number(device, kIOHIDProductIDKey), bus))
  }
  exit(0)
}

IOHIDManagerSetDeviceMatching(manager, [kIOHIDVendorIDKey: vendor, kIOHIDProductIDKey: product] as CFDictionary)
let found = (IOHIDManagerCopyDevices(manager) as? Set<IOHIDDevice> ?? []).filter { text($0, kIOHIDProductKey) == args[1] }
guard found.count == 1, let device = found.first else {
  print("기기 하나만 찾아야 하는데 \(found.count)개를 찾음. 끝냄")
  exit(1)
}
let result = IOHIDDeviceOpen(device, IOOptionBits(kIOHIDOptionsTypeSeizeDevice))
guard result == kIOReturnSuccess else {
  print(String(format: "열기 실패 0x%08X", UInt32(bitPattern: result)))
  exit(1)
}
let start = Date()
IOHIDDeviceRegisterInputValueCallback(device, { _, _, _, value in
  let element = IOHIDValueGetElement(value)
  print(String(format: "%6.2fs page 0x%02X usage 0x%02X = %d", Date().timeIntervalSince(start),
               IOHIDElementGetUsagePage(element), IOHIDElementGetUsage(element), IOHIDValueGetIntegerValue(value)))
}, nil)
IOHIDDeviceScheduleWithRunLoop(device, CFRunLoopGetCurrent(), CFRunLoopMode.defaultMode.rawValue)
print("듣는 중:", args[1])
CFRunLoopRunInMode(.defaultMode, args.count > 4 ? Double(args[4]) ?? 60 : 60, false)
