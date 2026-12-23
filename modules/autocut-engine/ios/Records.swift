import ExpoModulesCore

struct ProbeRecord: Record {
  @Field var duration: Double = 0
  @Field var width: Double = 0
  @Field var height: Double = 0
  @Field var hasAudio: Bool = false
  /// Milisegundos desde 1970, como en JavaScript.
  @Field var capturedAt: Double?
  @Field var playable: Bool = false
  @Field var codec: String?
}

struct SampleRecord: Record {
  @Field var t: Double = 0
  @Field var luma: Double = 0
  @Field var motion: Double = 0
  @Field var sharpness: Double = 0
}

struct SegmentRecord: Record {
  @Field var kind: String = "video"
  @Field var uri: URL?
  @Field var start: Double = 0
  @Field var duration: Double = 0
  @Field var fadeIn: Double = 0
  @Field var fadeOut: Double = 0
}

struct RenderJobRecord: Record {
  @Field var width: Int = 1080
  @Field var height: Int = 1920
  @Field var fps: Int = 30
  @Field var segments: [SegmentRecord] = []
}

struct RenderResultRecord: Record {
  @Field var uri: String = ""
  @Field var duration: Double = 0
  @Field var warnings: [String] = []
}
