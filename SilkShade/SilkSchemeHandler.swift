import Foundation
import WebKit

final class SilkSchemeHandler: NSObject, WKURLSchemeHandler {
    private let webRoot: URL?

    override init() {
        self.webRoot = Bundle.main.url(forResource: "Web", withExtension: nil)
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

        let fileURL: URL?
        if host == "app" {
            fileURL = webRoot?.appendingPathComponent(relativePath)
        } else if host == "models" {
            let decoded = relativePath.removingPercentEncoding ?? relativePath
            fileURL = ModelStore.shared.modelsDirectory.appendingPathComponent(decoded)
        } else {
            fileURL = nil
        }

        guard let target = fileURL,
              FileManager.default.fileExists(atPath: target.path),
              let data = try? Data(contentsOf: target) else {
            let response = HTTPURLResponse(
                url: url,
                statusCode: 404,
                httpVersion: "HTTP/1.1",
                headerFields: ["Access-Control-Allow-Origin": "*"]
            )!
            urlSchemeTask.didReceive(response)
            urlSchemeTask.didFinish()
            return
        }

        let mime = mimeType(for: target.pathExtension.lowercased())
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

    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {
        // No async tasks to cancel
    }

    private func mimeType(for ext: String) -> String {
        switch ext {
        case "html": return "text/html; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "js", "mjs": return "application/javascript; charset=utf-8"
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
