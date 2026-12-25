import Foundation
import WebKit

final class SilkSchemeHandler: NSObject, WKURLSchemeHandler {
    private let webRoot: URL?
    private let ioQueue = DispatchQueue(label: "com.personal.silkshade.schemeio", qos: .userInitiated)
    private var activeTasks = Set<ObjectIdentifier>()

    override init() {
        self.webRoot = Bundle.main.url(forResource: "Web", withExtension: nil)?.standardizedFileURL
        super.init()
    }

    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        guard let url = urlSchemeTask.request.url else {
            urlSchemeTask.didFailWithError(URLError(.badURL))
            return
        }

        let host = url.host ?? ""
        var relativePath = url.path
        if relativePath.hasPrefix("/") {
            relativePath.removeFirst()
        }
        if relativePath.isEmpty {
            relativePath = "index.html"
        }

        let targetURL = resolveSafeFileURL(host: host, relativePath: relativePath)
        guard let target = targetURL else {
            sendNotFound(url: url, task: urlSchemeTask)
            return
        }

        let taskID = ObjectIdentifier(urlSchemeTask)
        activeTasks.insert(taskID)

        ioQueue.async { [weak self] in
            guard let self = self else { return }
            let fileData: Data? = FileManager.default.fileExists(atPath: target.path)
                ? (try? Data(contentsOf: target))
                : nil

            DispatchQueue.main.async {
                guard self.activeTasks.remove(taskID) != nil else { return }
                guard let data = fileData else {
                    self.sendNotFound(url: url, task: urlSchemeTask)
                    return
                }

                let mime = self.mimeType(for: target.pathExtension.lowercased())
                let headers: [String: String] = [
                    "Content-Type": mime,
                    "Content-Length": "\(data.count)",
                    "Access-Control-Allow-Origin": "*",
                    "Cache-Control": "no-cache"
                ]
                let response = HTTPURLResponse(
                    url: url,
                    statusCode: 200,
                    httpVersion: "HTTP/1.1",
                    headerFields: headers
                )!
                urlSchemeTask.didReceive(response)
                urlSchemeTask.didReceive(data)
                urlSchemeTask.didFinish()
            }
        }
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {
        activeTasks.remove(ObjectIdentifier(urlSchemeTask))
    }

    private func resolveSafeFileURL(host: String, relativePath: String) -> URL? {
        let baseDir: URL?
        let candidate: URL?

        if host == "app" {
            baseDir = webRoot
            candidate = webRoot?.appendingPathComponent(relativePath).standardizedFileURL
        } else if host == "models" {
            let decoded = relativePath.removingPercentEncoding ?? relativePath
            let modelsDir = ModelStore.shared.modelsDirectory.standardizedFileURL
            baseDir = modelsDir
            candidate = modelsDir.appendingPathComponent(decoded).standardizedFileURL
        } else {
            return nil
        }

        guard let root = baseDir, let resolved = candidate else { return nil }
        guard resolved.path.hasPrefix(root.path + "/") else { return nil }
        return resolved
    }

    private func sendNotFound(url: URL, task: WKURLSchemeTask) {
        let response = HTTPURLResponse(
            url: url,
            statusCode: 404,
            httpVersion: "HTTP/1.1",
            headerFields: ["Access-Control-Allow-Origin": "*"]
        )!
        task.didReceive(response)
        task.didFinish()
    }

    private func mimeType(for ext: String) -> String {
        switch ext {
        case "html": return "text/html; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "js", "mjs": return "application/javascript; charset=utf-8"
        case "wasm": return "application/wasm"
        case "json": return "application/json; charset=utf-8"
        case "png": return "image/png"
        case "jpg", "jpeg": return "image/jpeg"
        case "webp": return "image/webp"
        case "svg": return "image/svg+xml"
        case "glb", "vrm": return "model/gltf-binary"
        case "gltf": return "model/gltf+json"
        default: return "application/octet-stream"
        }
    }
}
