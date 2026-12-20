import SwiftUI
import WebKit
import CoreMotion
import UIKit

final class BridgeCoordinator: NSObject, ObservableObject, WKScriptMessageHandler, WKNavigationDelegate {
    weak var webView: WKWebView?
    var onRequestImport: (() -> Void)?
    var onToggleDisguise: (() -> Void)?
    var onToast: ((String) -> Void)?

    private let motionManager = CMMotionManager()
    private let lightImpact = UIImpactFeedbackGenerator(style: .light)
    private let softImpact = UIImpactFeedbackGenerator(style: .soft)
    private let mediumImpact = UIImpactFeedbackGenerator(style: .medium)
    private let heavyImpact = UIImpactFeedbackGenerator(style: .heavy)
    private let rigidImpact = UIImpactFeedbackGenerator(style: .rigid)
    private let notifyFeedback = UINotificationFeedbackGenerator()

    private var motionEnabled = true

    override init() {
        super.init()
        lightImpact.prepare()
        softImpact.prepare()
        mediumImpact.prepare()
        heavyImpact.prepare()
        rigidImpact.prepare()
        startMotionUpdates()
    }

    deinit {
        motionManager.stopDeviceMotionUpdates()
    }

    private func startMotionUpdates() {
        guard motionManager.isDeviceMotionAvailable else { return }
        motionManager.deviceMotionUpdateInterval = 1.0 / 45.0
        motionManager.startDeviceMotionUpdates(to: .main) { [weak self] motion, _ in
            guard let self = self, self.motionEnabled, let m = motion else { return }
            let ax = m.userAcceleration.x
            let ay = m.userAcceleration.y
            let az = m.userAcceleration.z
            let gx = m.gravity.x
            let gy = m.gravity.y
            let js = String(
                format: "window.SilkNative && window.SilkNative.onMotion(%.4f,%.4f,%.4f,%.4f,%.4f);",
                ax, ay, az, gx, gy
            )
            self.webView?.evaluateJavaScript(js, completionHandler: nil)
        }
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "nativeBridge",
              let body = message.body as? [String: Any],
              let action = body["action"] as? String else { return }

        switch action {
        case "haptic":
            let style = body["style"] as? String ?? "light"
            triggerHaptic(style)

        case "toast":
            if let text = body["text"] as? String {
                DispatchQueue.main.async { self.onToast?(text) }
            }

        case "importModel":
            DispatchQueue.main.async { self.onRequestImport?() }

        case "listModels":
            pushModelList()

        case "deleteModel":
            if let fileName = body["fileName"] as? String {
                ModelStore.shared.deleteModel(fileName: fileName)
                pushModelList()
            }

        case "setMotionEnabled":
            motionEnabled = body["enabled"] as? Bool ?? true

        case "toggleDisguise":
            DispatchQueue.main.async { self.onToggleDisguise?() }

        case "savePhoto":
            if let base64 = body["dataUrl"] as? String {
                saveBase64Image(base64)
            }

        default:
            break
        }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        pushModelList()
    }

    func pushModelList(selectModelId: String? = nil) {
        let models = ModelStore.shared.listModels()
        guard let data = try? JSONEncoder().encode(models),
              let jsonStr = String(data: data, encoding: .utf8) else { return }
        let selectArg = selectModelId.map { "\"\($0)\"" } ?? "null"
        let js = "window.SilkNative && window.SilkNative.onModelListUpdated(\(jsonStr), \(selectArg));"
        DispatchQueue.main.async {
            self.webView?.evaluateJavaScript(js, completionHandler: nil)
        }
    }

    private func triggerHaptic(_ style: String) {
        DispatchQueue.main.async {
            switch style {
            case "soft":
                self.softImpact.impactOccurred(intensity: 0.7)
            case "light":
                self.lightImpact.impactOccurred(intensity: 0.65)
            case "medium":
                self.mediumImpact.impactOccurred(intensity: 0.85)
            case "heavy":
                self.heavyImpact.impactOccurred(intensity: 1.0)
            case "tear":
                self.rigidImpact.impactOccurred(intensity: 0.92)
            case "snap":
                self.heavyImpact.impactOccurred(intensity: 0.96)
            case "success":
                self.notifyFeedback.notificationOccurred(.success)
            default:
                self.lightImpact.impactOccurred()
            }
        }
    }

    private func saveBase64Image(_ dataUrl: String) {
        let cleaned = dataUrl.replacingOccurrences(of: "data:image/png;base64,", with: "")
        guard let imgData = Data(base64Encoded: cleaned),
              let image = UIImage(data: imgData) else {
            DispatchQueue.main.async { self.onToast?("截图解码失败") }
            return
        }
        UIImageWriteToSavedPhotosAlbum(image, nil, nil, nil)
        triggerHaptic("success")
        DispatchQueue.main.async { self.onToast?("已保存到系统相册") }
    }
}

struct SilkWebView: UIViewRepresentable {
    @ObservedObject var coordinator: BridgeCoordinator

    func makeCoordinator() -> BridgeCoordinator {
        coordinator
    }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.setURLSchemeHandler(SilkSchemeHandler(), forURLScheme: "silkshade")

        let contentController = WKUserContentController()
        contentController.add(context.coordinator, name: "nativeBridge")
        config.userContentController = contentController

        let webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = context.coordinator
        webView.isOpaque = false
        webView.backgroundColor = UIColor(red: 0.08, green: 0.04, blue: 0.14, alpha: 1.0)
        webView.scrollView.isScrollEnabled = false
        webView.scrollView.bounces = false
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        #if DEBUG
        if #available(iOS 16.4, *) {
            webView.isInspectable = true
        }
        #endif

        context.coordinator.webView = webView

        if let url = URL(string: "silkshade://app/index.html") {
            webView.load(URLRequest(url: url))
        }
        return webView
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}
}
