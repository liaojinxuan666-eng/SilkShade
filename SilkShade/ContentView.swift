import SwiftUI
import UniformTypeIdentifiers

struct ContentView: View {
    @StateObject private var coordinator = BridgeCoordinator()
    @State private var showImporter = false
    @State private var isDisguised = false
    @State private var toastMessage: String?

    private var allowedTypes: [UTType] {
        var types: [UTType] = [.data, .item]
        if let glb = UTType(filenameExtension: "glb") { types.insert(glb, at: 0) }
        if let gltf = UTType(filenameExtension: "gltf") { types.insert(gltf, at: 0) }
        if let vrm = UTType(filenameExtension: "vrm") { types.insert(vrm, at: 0) }
        return types
    }

    var body: some View {
        ZStack {
            SilkWebView(coordinator: coordinator)
                .ignoresSafeArea()

            if let toast = toastMessage {
                VStack {
                    Text(toast)
                        .font(.system(size: 13, weight: .medium))
                        .foregroundColor(.white)
                        .padding(.horizontal, 16)
                        .padding(.vertical, 9)
                        .background(.ultraThinMaterial, in: Capsule())
                        .padding(.top, 64)
                    Spacer()
                }
                .allowsHitTesting(false)
                .transition(.opacity.combined(with: .move(edge: .top)))
            }

            if isDisguised {
                DisguiseNotesView {
                    withAnimation(.easeInOut(duration: 0.2)) {
                        isDisguised = false
                    }
                    coordinator.setDisguised(false)
                }
                .transition(.opacity)
                .zIndex(99)
            }
        }
        .onAppear {
            coordinator.onRequestImport = { showImporter = true }
            coordinator.onToggleDisguise = {
                withAnimation(.easeInOut(duration: 0.15)) {
                    isDisguised.toggle()
                }
                coordinator.setDisguised(isDisguised)
            }
            coordinator.onToast = { msg in showToast(msg) }
        }
        .fileImporter(
            isPresented: $showImporter,
            allowedContentTypes: allowedTypes,
            allowsMultipleSelection: false
        ) { result in
            switch result {
            case .success(let urls):
                guard let url = urls.first else { return }
                do {
                    let stored = try ModelStore.shared.importModel(from: url)
                    coordinator.pushModelList(selectModelId: stored.id)
                    showToast("已导入模型：\(stored.name)")
                } catch {
                    showToast("导入失败：\(error.localizedDescription)")
                }
            case .failure(let error):
                showToast("取消导入：\(error.localizedDescription)")
            }
        }
    }

    private func showToast(_ msg: String) {
        withAnimation { toastMessage = msg }
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.2) {
            withAnimation {
                if toastMessage == msg { toastMessage = nil }
            }
        }
    }
}

private struct DisguiseNotesView: View {
    let onUnlock: () -> Void
    @State private var noteText = """
    周报待办清单：
    1. 完成移动端 WebGL 渲染管线性能对比
    2. 整理着色器内存占用与帧率测试数据
    3. 复盘下周迭代排期与测试用例
    """

    var body: some View {
        NavigationStack {
            TextEditor(text: $noteText)
                .font(.system(size: 16))
                .padding()
                .navigationTitle("备忘录")
                .toolbar {
                    ToolbarItem(placement: .topBarTrailing) {
                        Button("完成") {}
                            .simultaneousGesture(TapGesture(count: 2).onEnded {
                                onUnlock()
                            })
                    }
                }
        }
        .preferredColorScheme(.light)
    }
}
