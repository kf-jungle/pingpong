// 기기 음성을 파일이나 기본 출력으로 보내지 않는다. 한 번에 한 문장만 받는다.
import AVFoundation
import Foundation

guard let voice = AVSpeechSynthesisVoice(language: "ko-KR") else { exit(2) }
let speaker = AVSpeechSynthesizer()
let output = FileHandle.standardOutput
final class Audio {
    var rate: UInt32 = 0
    var samples = Data()
    var finished = false
}

func nextLine() {
    guard let text = readLine() else { exit(0) }
    guard !text.isEmpty, text.count <= 180 else { exit(3) }
    let audio = Audio()
    let phrase = AVSpeechUtterance(string: text)
    phrase.voice = voice
    phrase.rate = AVSpeechUtteranceDefaultSpeechRate * 1.08
    speaker.write(phrase) { buffer in
        guard !audio.finished else { return }
        guard let pcm = buffer as? AVAudioPCMBuffer else { exit(4) }
        // Yuna는 마지막에 빈 버퍼 대신 무음 한 프레임을 보내기도 한다.
        let silentEnd = pcm.frameLength == 1 && pcm.format.channelCount == 1
            && pcm.floatChannelData?[0][0] == 0
        if pcm.frameLength == 0 || silentEnd {
            guard !audio.samples.isEmpty else { return }
            audio.finished = true
            withUnsafeBytes(of: audio.rate.littleEndian) { output.write(Data($0)) }
            withUnsafeBytes(of: UInt32(audio.samples.count).littleEndian) { output.write(Data($0)) }
            output.write(audio.samples)
            DispatchQueue.main.async { nextLine() }
            return
        }
        guard let channel = pcm.floatChannelData, pcm.format.channelCount == 1,
              audio.samples.count < 8000000 else { exit(6) }
        audio.rate = UInt32(pcm.format.sampleRate)
        audio.samples.append(Data(bytes: channel[0], count: Int(pcm.frameLength) * 4))
    }
}
nextLine()
RunLoop.main.run()
