// 잰 신호를 그대로 넣어 버튼 이름이 나오는지 본다.
import Foundation

@main struct Test {
  static func decode(_ lines: [String]) -> [Button] {
    var decoder = BeautyR1Decoder()
    return lines.compactMap { line in
      let p = line.split(separator: " ") // "11.30s page 0x01 usage 0x31 = -2047"
      guard p.count == 7, p[1] == "page", let page = UInt32(p[2].dropFirst(2), radix: 16),
            let id = UInt32(p[4].dropFirst(2), radix: 16), let value = Int(p[6]) else { return nil }
      return decoder.feed(Usage(page: page, id: id), value)
    }
  }

  static func main() throws {
    let log = try String(contentsOfFile: CommandLine.arguments[1], encoding: .utf8).components(separatedBy: "\n")
    let all = Button.allCases
    precondition(decode(log) == all, "측정 기록: \(decode(log))")
    precondition(decode(log + log + log) == all + all + all, "세 번 이어서")
    // 떼는 신호가 하나 빠져도 다음 버튼을 엉뚱하게 읽지 않는다
    let lines = log.filter { $0.contains(" page ") }
    let releases = lines.indices.filter { lines[$0].contains("0x09 usage 0x01 = 0") }
    for (i, at) in releases.enumerated() {
      var broken = lines
      broken.remove(at: at)
      // OK와 하트는 떼는 순간에 정해지므로 그 버튼만 빠진다
      let expected = all.filter { $0 != all[i] || i < 4 }
      precondition(decode(broken) == expected, "\(all[i])의 떼는 신호 빠짐: \(decode(broken))")
    }
    // 누르는 도중에 연결된 경우: 떼는 신호만 오면 아무 버튼도 아니다
    precondition(decode(["1s page 0x09 usage 0x01 = 0"]).isEmpty)
    // 보통 마우스 클릭(자리 잡기 없음)은 버튼이 아니다
    precondition(decode(["1s page 0x09 usage 0x01 = 1", "1s page 0x09 usage 0x01 = 0"]).isEmpty)
    // 키를 보내는 기종
    var keys: any Decoder = KeyDecoder(keys: [Usage(page: 0x0C, id: 0xE9): .up])
    precondition(keys.feed(Usage(page: 0x0C, id: 0xE9), 1) == .up)
    precondition(keys.feed(Usage(page: 0x0C, id: 0xE9), 0) == nil)
    // 이름이나 번호가 하나라도 다르면 열지 않는다
    precondition(RemoteModel.find(name: "Beauty-R1", vendor: 0x05AC, product: 0x022C) != nil)
    precondition(RemoteModel.find(name: "Magic Keyboard", vendor: 0x05AC, product: 0x022C) == nil)
    print("ok 리모컨 신호 해석")
  }
}
