import Foundation

struct StoredModel: Codable, Identifiable {
    let id: String
    let name: String
    let fileName: String
    let url: String
}

final class ModelStore {
    static let shared = ModelStore()

    var modelsDirectory: URL {
        let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        let dir = docs.appendingPathComponent("Models", isDirectory: true)
        if !FileManager.default.fileExists(atPath: dir.path) {
            try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        }
        return dir
    }

    func listModels() -> [StoredModel] {
        guard let files = try? FileManager.default.contentsOfDirectory(
            at: modelsDirectory,
            includingPropertiesForKeys: [.creationDateKey],
            options: [.skipsHiddenFiles]
        ) else {
            return []
        }

        return files
            .filter { ["glb", "gltf", "vrm"].contains($0.pathExtension.lowercased()) }
            .sorted { $0.lastPathComponent < $1.lastPathComponent }
            .map { fileURL in
                let fileName = fileURL.lastPathComponent
                let displayName = fileURL.deletingPathExtension().lastPathComponent
                let encoded = fileName.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? fileName
                return StoredModel(
                    id: fileName,
                    name: displayName,
                    fileName: fileName,
                    url: "silkshade://models/\(encoded)"
                )
            }
    }

    func importModel(from sourceURL: URL) throws -> StoredModel {
        let accessed = sourceURL.startAccessingSecurityScopedResource()
        defer {
            if accessed { sourceURL.stopAccessingSecurityScopedResource() }
        }

        let cleanName = sanitizedFileName(sourceURL.lastPathComponent)
        let destURL = modelsDirectory.appendingPathComponent(cleanName)
        if FileManager.default.fileExists(atPath: destURL.path) {
            try FileManager.default.removeItem(at: destURL)
        }
        try FileManager.default.copyItem(at: sourceURL, to: destURL)

        let encoded = cleanName.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? cleanName
        return StoredModel(
            id: cleanName,
            name: destURL.deletingPathExtension().lastPathComponent,
            fileName: cleanName,
            url: "silkshade://models/\(encoded)"
        )
    }

    func deleteModel(fileName: String) {
        let safeName = sanitizedFileName(fileName)
        guard !safeName.isEmpty else { return }
        let baseDir = modelsDirectory.standardizedFileURL
        let target = baseDir.appendingPathComponent(safeName).standardizedFileURL
        guard target.path.hasPrefix(baseDir.path + "/") else { return }
        try? FileManager.default.removeItem(at: target)
    }

    private func sanitizedFileName(_ raw: String) -> String {
        let base = URL(fileURLWithPath: raw).lastPathComponent
        return base.replacingOccurrences(of: "/", with: "_")
    }
}
