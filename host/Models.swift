// 쓸 수 있는 리모컨 목록. 새 기종은 여기에 한 줄 더한다. 순서는 CLAUDE.md의 "리모컨 더하기".

protocol Decoder {
  /// 버튼이 정해진 순간 한 번만 돌려준다.
  mutating func feed(_ usage: Usage, _ value: Int) -> Button?
}

/// 버튼마다 정해진 키(키보드 키, 미디어 키)를 보내는 보통 리모컨용.
struct KeyDecoder: Decoder {
  let keys: [Usage: Button]
  mutating func feed(_ usage: Usage, _ value: Int) -> Button? { value != 0 ? keys[usage] : nil }
}

struct RemoteModel {
  let name: String
  let vendor: Int
  let product: Int
  let makeDecoder: () -> any Decoder

  static let all = [
    // 0x05AC는 애플 번호를 흉내 낸 것이다. 그래서 어느 기종이든 이름까지 같아야 연다.
    RemoteModel(name: "Beauty-R1", vendor: 0x05AC, product: 0x022C) { BeautyR1Decoder() },
  ]

  static func find(name: String?, vendor: Int?, product: Int?) -> RemoteModel? {
    all.first { $0.name == name && $0.vendor == vendor && $0.product == product }
  }
}
