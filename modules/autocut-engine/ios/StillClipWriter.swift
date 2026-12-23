import AVFoundation
import UIKit

/// Convierte una foto en un vídeo mudo para que entre en la composición como un clip más.
enum StillClipWriter {
  static func write(photo url: URL, size: CGSize, duration: CMTime, fps: Int) async throws -> URL {
    guard let image = UIImage(contentsOfFile: url.path) else { throw MissingMediaException() }

    let output = FileManager.default.temporaryDirectory
      .appendingPathComponent("autocut-still-\(UUID().uuidString).mov")
    let writer = try AVAssetWriter(outputURL: output, fileType: .mov)
    let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
      AVVideoCodecKey: AVVideoCodecType.h264,
      AVVideoWidthKey: Int(size.width),
      AVVideoHeightKey: Int(size.height)
    ])
    input.expectsMediaDataInRealTime = false
    let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [
      kCVPixelBufferPixelFormatTypeKey as String: Int(kCVPixelFormatType_32BGRA),
      kCVPixelBufferWidthKey as String: Int(size.width),
      kCVPixelBufferHeightKey as String: Int(size.height)
    ])
    writer.add(input)
    guard writer.startWriting() else { throw failure(writer) }
    writer.startSession(atSourceTime: .zero)

    guard let pool = adaptor.pixelBufferPool, let buffer = draw(image, size: size, pool: pool) else {
      writer.cancelWriting()
      throw ExportFailedException("no se ha podido preparar una foto")
    }
    // Dos fotogramas bastan: el primero se mantiene hasta que llega el último.
    let last = CMTimeMaximum(.zero, duration - CMTime(value: 1, timescale: CMTimeScale(fps)))
    for time in last > .zero ? [CMTime.zero, last] : [CMTime.zero] {
      while !input.isReadyForMoreMediaData { try await Task.sleep(nanoseconds: 5_000_000) }
      guard adaptor.append(buffer, withPresentationTime: time) else { throw failure(writer) }
    }
    input.markAsFinished()
    writer.endSession(atSourceTime: duration)
    await writer.finishWriting()
    guard writer.status == .completed else { throw failure(writer) }
    return output
  }

  private static func failure(_ writer: AVAssetWriter) -> Error {
    ExportFailedException(writer.error?.localizedDescription ?? "no se ha podido preparar una foto")
  }

  /// Rellena el encuadre y recorta lo que sobra, igual que con los vídeos.
  private static func draw(_ image: UIImage, size: CGSize, pool: CVPixelBufferPool) -> CVPixelBuffer? {
    var created: CVPixelBuffer?
    CVPixelBufferPoolCreatePixelBuffer(nil, pool, &created)
    guard let buffer = created else { return nil }
    CVPixelBufferLockBaseAddress(buffer, [])
    defer { CVPixelBufferUnlockBaseAddress(buffer, []) }
    guard let context = CGContext(
      data: CVPixelBufferGetBaseAddress(buffer),
      width: Int(size.width),
      height: Int(size.height),
      bitsPerComponent: 8,
      bytesPerRow: CVPixelBufferGetBytesPerRow(buffer),
      space: CGColorSpaceCreateDeviceRGB(),
      bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue
    ) else { return nil }

    let scale = max(size.width / image.size.width, size.height / image.size.height)
    let fitted = CGSize(width: image.size.width * scale, height: image.size.height * scale)
    let origin = CGPoint(x: (size.width - fitted.width) / 2, y: (size.height - fitted.height) / 2)
    // UIKit dibuja con el origen arriba y respeta la orientación de la foto.
    context.translateBy(x: 0, y: size.height)
    context.scaleBy(x: 1, y: -1)
    UIGraphicsPushContext(context)
    image.draw(in: CGRect(origin: origin, size: fitted))
    UIGraphicsPopContext()
    return buffer
  }
}
