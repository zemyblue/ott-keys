// Beauty-R1이 보내는 마우스 흉내 신호를 버튼 이름으로 바꾼다. 측정값은 CLAUDE.md의 표.

enum Button: String, CaseIterable { case up, down, left, right, ok, heart }

/// HID 신호 종류 (USB HID Usage Tables의 번호)
struct Usage: Hashable {
  let page: UInt32
  let id: UInt32
  static let moveX = Usage(page: 0x01, id: 0x30)
  static let moveY = Usage(page: 0x01, id: 0x31)
  static let mouseButton = Usage(page: 0x09, id: 0x01)
}

struct BeautyR1Decoder: Decoder {
  /// 누른 채 이만큼 움직이면 방향 버튼이다. 잰 값은 32~61.
  static let dragMin = 16
  /// 이보다 크면 끌기가 아니라 다음 버튼이 커서를 구석으로 보내는 이동이다. 떼는 신호가 빠진 것이므로 새로 시작한다.
  static let dragMax = 200
  /// 자리 잡기의 세로 이동: OK는 -120, 하트는 -50. 가운데 값으로 나눈다.
  static let okBelow = -85
  /// 자리 잡기로 볼 수 있는 범위. 구석으로 보내는 이동(±1535, ±2047)과 0은 아니다.
  static let settle = -200 ... -20

  private var x = 0
  private var y = 0
  private var pressed = false
  private var settledY = 0
  private var sent = false

  /// 버튼이 정해진 순간 한 번만 돌려준다.
  mutating func feed(_ usage: Usage, _ value: Int) -> Button? {
    switch usage {
    case .moveX:
      if pressed, abs(value) > Self.dragMax { pressed = false }
      if pressed { return drag(value, negative: .right, positive: .left) }
      x = value
    case .moveY:
      if pressed, abs(value) > Self.dragMax { pressed = false }
      if pressed { return drag(value, negative: .down, positive: .up) }
      y = value
    case .mouseButton:
      if value != 0 {
        pressed = true
        sent = false
        settledY = y
      } else if pressed {
        pressed = false
        defer { x = 0; y = 0 }
        if !sent, x > 0, Self.settle.contains(settledY) { return settledY < Self.okBelow ? .ok : .heart }
      }
    default:
      break
    }
    return nil
  }

  private mutating func drag(_ value: Int, negative: Button, positive: Button) -> Button? {
    if sent || abs(value) < Self.dragMin { return nil }
    sent = true
    return value < 0 ? negative : positive
  }
}
