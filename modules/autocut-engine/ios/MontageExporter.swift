import AVFoundation
import CoreMedia

/// Une los tramos en una composición y la exporta a MP4.
enum MontageExporter {
  static func export(
    _ job: RenderJobRecord,
    task: CancellableTask,
    onProgress: @escaping (Double) -> Void
  ) async throws -> RenderResultRecord {
    let size = CGSize(width: job.width, height: job.height)
    let composition = AVMutableComposition()
    guard
      let video = composition.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid),
      let audio = composition.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid)
    else { throw ExportFailedException("no se ha podido crear la composición") }

    var instructions: [AVMutableVideoCompositionInstruction] = []
    let volume = AVMutableAudioMixInputParameters(track: audio)
    var temporaryFiles: [URL] = []
    defer { temporaryFiles.forEach { try? FileManager.default.removeItem(at: $0) } }

    var cursor = CMTime.zero
    var elapsed = 0.0
    var hasSound = false

    for segment in job.segments {
      try task.checkCancelled()
      guard let uri = segment.uri else { throw MissingMediaException() }

      // Los límites se ajustan a fotogramas sobre el total para no acumular deriva.
      elapsed += segment.duration
      let boundary = CMTime(value: CMTimeValue((elapsed * Double(job.fps)).rounded()), timescale: CMTimeScale(job.fps))
      let wanted = boundary - cursor
      guard wanted > .zero else { continue }

      let isPhoto = segment.kind == "photo"
      var source = uri
      if isPhoto {
        source = try await StillClipWriter.write(photo: uri, size: size, duration: wanted, fps: job.fps)
        temporaryFiles.append(source)
      }
      let asset = AVURLAsset(url: source)
      guard let track = try await asset.loadTracks(withMediaType: .video).first else {
        throw UnreadableMediaException()
      }

      let start = CMTime(seconds: isPhoto ? 0 : segment.start, preferredTimescale: 600)
      let available = try await track.load(.timeRange)
      let range = CMTimeRange(start: start, duration: wanted).intersection(available)
      guard range.duration > .zero else { continue }
      try video.insertTimeRange(range, of: track, at: cursor)
      let placed = CMTimeRange(start: cursor, duration: range.duration)

      let (naturalSize, transform) = try await track.load(.naturalSize, .preferredTransform)
      let layer = AVMutableVideoCompositionLayerInstruction(assetTrack: video)
      layer.setTransform(fill(naturalSize, transform, into: size), at: cursor)
      let (fadeIn, fadeOut) = fades(segment, in: placed)
      if let fadeIn { layer.setOpacityRamp(fromStartOpacity: 0, toEndOpacity: 1, timeRange: fadeIn) }
      if let fadeOut { layer.setOpacityRamp(fromStartOpacity: 1, toEndOpacity: 0, timeRange: fadeOut) }

      let instruction = AVMutableVideoCompositionInstruction()
      instruction.timeRange = placed
      instruction.layerInstructions = [layer]
      instructions.append(instruction)

      if let sound = try await asset.loadTracks(withMediaType: .audio).first {
        let audible = range.intersection(try await sound.load(.timeRange))
        if audible.duration > .zero {
          try audio.insertTimeRange(audible, of: sound, at: cursor + (audible.start - range.start))
          hasSound = true
          volume.setVolume(1, at: cursor)
          if let fadeIn { volume.setVolumeRamp(fromStartVolume: 0, toEndVolume: 1, timeRange: fadeIn) }
          if let fadeOut { volume.setVolumeRamp(fromStartVolume: 1, toEndVolume: 0, timeRange: fadeOut) }
        }
      }
      cursor = placed.end
    }

    guard !instructions.isEmpty else { throw ExportFailedException("el montaje está vacío") }
    // Una pista de sonido vacía hace fallar la exportación.
    if !hasSound { composition.removeTrack(audio) }

    let videoComposition = AVMutableVideoComposition()
    videoComposition.renderSize = size
    videoComposition.frameDuration = CMTime(value: 1, timescale: CMTimeScale(job.fps))
    videoComposition.instructions = instructions
    // El iPhone graba en HDR; se convierte a BT.709 para que se vea igual en todas partes.
    videoComposition.colorPrimaries = AVVideoColorPrimaries_ITU_R_709_2
    videoComposition.colorTransferFunction = AVVideoTransferFunction_ITU_R_709_2
    videoComposition.colorYCbCrMatrix = AVVideoYCbCrMatrix_ITU_R_709_2

    guard let session = AVAssetExportSession(asset: composition, presetName: AVAssetExportPresetHighestQuality) else {
      throw ExportFailedException("este iPhone no admite la configuración pedida")
    }
    let output = FileManager.default.temporaryDirectory
      .appendingPathComponent("autocut-\(UUID().uuidString).mp4")
    session.outputURL = output
    session.outputFileType = .mp4
    session.videoComposition = videoComposition
    session.shouldOptimizeForNetworkUse = true
    if hasSound {
      let mix = AVMutableAudioMix()
      mix.inputParameters = [volume]
      session.audioMix = mix
    }

    task.onCancel { session.cancelExport() }
    try task.checkCancelled()
    let polling = Task {
      while !Task.isCancelled {
        onProgress(Double(session.progress))
        try? await Task.sleep(nanoseconds: 100_000_000)
      }
    }
    await session.export()
    polling.cancel()

    guard session.status == .completed else {
      try? FileManager.default.removeItem(at: output)
      try task.checkCancelled()
      throw ExportFailedException(session.error?.localizedDescription ?? "error desconocido")
    }
    onProgress(1)

    var result = RenderResultRecord()
    result.uri = output.absoluteString
    result.duration = cursor.seconds
    return result
  }

  /// Endereza el vídeo según su orientación, lo escala hasta llenar el encuadre y lo centra.
  private static func fill(_ size: CGSize, _ transform: CGAffineTransform, into target: CGSize) -> CGAffineTransform {
    let upright = CGRect(origin: .zero, size: size).applying(transform)
    let scale = max(target.width / upright.width, target.height / upright.height)
    return transform
      .concatenating(CGAffineTransform(translationX: -upright.minX, y: -upright.minY))
      .concatenating(CGAffineTransform(scaleX: scale, y: scale))
      .concatenating(CGAffineTransform(
        translationX: (target.width - upright.width * scale) / 2,
        y: (target.height - upright.height * scale) / 2
      ))
  }

  private static func fades(_ segment: SegmentRecord, in range: CMTimeRange) -> (CMTimeRange?, CMTimeRange?) {
    let inLength = CMTime(seconds: segment.fadeIn, preferredTimescale: 600)
    let outLength = CMTime(seconds: segment.fadeOut, preferredTimescale: 600)
    return (
      segment.fadeIn > 0 ? CMTimeRange(start: range.start, duration: inLength) : nil,
      segment.fadeOut > 0 ? CMTimeRange(start: range.end - outLength, duration: outLength) : nil
    )
  }
}
