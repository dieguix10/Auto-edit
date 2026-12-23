import ExpoModulesCore

/// Puente entre TypeScript y el motor. Aquí no hay lógica de vídeo.
public class AutocutEngineModule: Module {
  private let tasks = TaskRegistry()

  public func definition() -> ModuleDefinition {
    Name("AutocutEngine")

    Events("onProgress")

    AsyncFunction("probe") { (url: URL) async throws -> ProbeRecord in
      try await MediaProbe.probe(url)
    }

    AsyncFunction("analyze") { (url: URL, times: [Double], gridWidth: Int, gridHeight: Int, taskId: String) async throws -> [SampleRecord] in
      let task = self.tasks.begin(taskId)
      defer { self.tasks.end(taskId) }
      return try await FrameAnalyzer.analyze(
        url: url, times: times, gridWidth: gridWidth, gridHeight: gridHeight, task: task
      ) { progress in
        self.report(taskId, progress)
      }
    }

    AsyncFunction("render") { (job: RenderJobRecord, taskId: String) async throws -> RenderResultRecord in
      let task = self.tasks.begin(taskId)
      defer { self.tasks.end(taskId) }
      return try await MontageExporter.export(job, task: task) { progress in
        self.report(taskId, progress)
      }
    }

    Function("cancel") { (taskId: String) in
      self.tasks.cancel(taskId)
    }
  }

  private func report(_ taskId: String, _ progress: Double) {
    sendEvent("onProgress", ["taskId": taskId, "progress": progress])
  }
}
