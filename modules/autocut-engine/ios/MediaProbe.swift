import AVFoundation
import CoreMedia

enum MediaProbe {
  static func probe(_ url: URL) async throws -> ProbeRecord {
    let asset = AVURLAsset(url: url)
    guard let track = try await asset.loadTracks(withMediaType: .video).first else {
      throw UnreadableMediaException()
    }
    let (size, transform) = try await track.load(.naturalSize, .preferredTransform)
    let display = CGRect(origin: .zero, size: size).applying(transform)
    let audioTracks = try await asset.loadTracks(withMediaType: .audio)
    let created = try await asset.load(.creationDate)
    let date = try await created?.load(.dateValue)
    let descriptions = try await track.load(.formatDescriptions)

    var result = ProbeRecord()
    result.duration = try await asset.load(.duration).seconds
    result.width = Double(abs(display.width))
    result.height = Double(abs(display.height))
    result.hasAudio = !audioTracks.isEmpty
    result.capturedAt = date.map { $0.timeIntervalSince1970 * 1000 }
    result.playable = try await track.load(.isDecodable)
    result.codec = descriptions.first.map { fourCC(CMFormatDescriptionGetMediaSubType($0)) }
    return result
  }

  private static func fourCC(_ code: FourCharCode) -> String {
    let bytes = [24, 16, 8, 0].map { UInt8((code >> UInt32($0)) & 0xff) }
    return String(bytes: bytes, encoding: .ascii) ?? "?"
  }
}
