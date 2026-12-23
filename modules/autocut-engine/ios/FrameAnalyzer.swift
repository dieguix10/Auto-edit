import AVFoundation
import CoreGraphics

/// Reduce fotogramas a una rejilla de grises y los mide.
/// Las fórmulas son las de `src/core/analysis.ts`: si cambian allí, deben cambiar aquí.
enum FrameAnalyzer {
  static func analyze(
    url: URL,
    times: [Double],
    gridWidth: Int,
    gridHeight: Int,
    task: CancellableTask,
    onProgress: (Double) -> Void
  ) async throws -> [SampleRecord] {
    let generator = AVAssetImageGenerator(asset: AVURLAsset(url: url))
    generator.appliesPreferredTrackTransform = true
    generator.maximumSize = CGSize(width: 192, height: 192)
    let tolerance = CMTime(seconds: 0.12, preferredTimescale: 600)
    generator.requestedTimeToleranceBefore = tolerance
    generator.requestedTimeToleranceAfter = tolerance

    var samples: [SampleRecord] = []
    var previous: [UInt8]?
    for (index, time) in times.enumerated() {
      try task.checkCancelled()
      // Un fotograma ilegible no invalida el resto del archivo.
      if let frame = try? await generator.image(at: CMTime(seconds: time, preferredTimescale: 600)),
        let gray = grayscale(frame.image, width: gridWidth, height: gridHeight) {
        samples.append(measure(time, gray, previous, gridWidth, gridHeight))
        previous = gray
      }
      onProgress(Double(index + 1) / Double(times.count))
    }
    guard !samples.isEmpty else { throw UnreadableMediaException() }
    return samples
  }

  private static func grayscale(_ image: CGImage, width: Int, height: Int) -> [UInt8]? {
    var pixels = [UInt8](repeating: 0, count: width * height)
    let drawn = pixels.withUnsafeMutableBytes { buffer -> Bool in
      guard let context = CGContext(
        data: buffer.baseAddress,
        width: width,
        height: height,
        bitsPerComponent: 8,
        bytesPerRow: width,
        space: CGColorSpaceCreateDeviceGray(),
        bitmapInfo: CGImageAlphaInfo.none.rawValue
      ) else { return false }
      context.interpolationQuality = .medium
      context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
      return true
    }
    return drawn ? pixels : nil
  }

  private static func measure(
    _ time: Double, _ gray: [UInt8], _ previous: [UInt8]?, _ width: Int, _ height: Int
  ) -> SampleRecord {
    var sum = 0
    var difference = 0
    var edges = 0
    for y in 0..<height {
      for x in 0..<width {
        let i = y * width + x
        let value = Int(gray[i])
        sum += value
        if let previous { difference += abs(value - Int(previous[i])) }
        if x + 1 < width { edges += abs(Int(gray[i + 1]) - value) }
        if y + 1 < height { edges += abs(Int(gray[i + width]) - value) }
      }
    }
    let pixels = Double(width * height)
    var sample = SampleRecord()
    sample.t = time
    sample.luma = Double(sum) / pixels / 255
    sample.motion = Double(difference) / pixels / 255
    sample.sharpness = Double(edges) / (2 * pixels) / 255
    return sample
  }
}
