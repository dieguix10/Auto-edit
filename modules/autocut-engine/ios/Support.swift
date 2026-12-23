import ExpoModulesCore
import Foundation

final class UnreadableMediaException: Exception, @unchecked Sendable {
  override var reason: String { "El archivo no contiene vídeo o está dañado." }
}

final class MissingMediaException: Exception, @unchecked Sendable {
  override var reason: String { "Uno de los archivos originales ya no está disponible." }
}

final class CancelledException: Exception, @unchecked Sendable {
  override var reason: String { "Cancelado" }
}

final class ExportFailedException: GenericException<String>, @unchecked Sendable {
  override var reason: String { "La exportación se ha detenido: \(param)" }
}

/// Tarea cancelable desde JavaScript.
final class CancellableTask: @unchecked Sendable {
  private let lock = NSLock()
  private var cancelled = false
  private var handler: (() -> Void)?

  func cancel() {
    lock.lock()
    cancelled = true
    let action = handler
    handler = nil
    lock.unlock()
    action?()
  }

  func checkCancelled() throws {
    lock.lock()
    defer { lock.unlock() }
    if cancelled { throw CancelledException() }
  }

  /// Se ejecuta al cancelar, o de inmediato si ya estaba cancelada.
  func onCancel(_ action: @escaping () -> Void) {
    lock.lock()
    let alreadyCancelled = cancelled
    if !alreadyCancelled { handler = action }
    lock.unlock()
    if alreadyCancelled { action() }
  }
}

final class TaskRegistry: @unchecked Sendable {
  private let lock = NSLock()
  private var tasks: [String: CancellableTask] = [:]

  func begin(_ id: String) -> CancellableTask {
    lock.lock()
    defer { lock.unlock() }
    let task = CancellableTask()
    tasks[id] = task
    return task
  }

  func end(_ id: String) {
    lock.lock()
    defer { lock.unlock() }
    tasks[id] = nil
  }

  func cancel(_ id: String) {
    lock.lock()
    let task = tasks[id]
    lock.unlock()
    task?.cancel()
  }
}
