# PDF イメージのビルド素材

資料テンプレートから分離した共通 CSS、フォント、PlantUML とコンテナーのビルド設定です。CLI と VS Code 拡張のソースはこのリポジトリの `src/` にあります。

Windows で Node.js の依存パッケージを準備した後、リポジトリ直下で次を実行します。

```powershell
.\image-builder\prepare.ps1
wslc build -t markdown-pdf-template:local .\image-builder\context
```

ビルド後は資料テンプレートのワークスペースをマウントし、`docs/index.md` と `docs/integrated.md` の PDF を検証します。新しいイメージはバージョン付きタグでレジストリに登録し、資料テンプレート側のセットアップ設定のタグ、イメージ ID およびアーカイブのハッシュを適切に更新してください。既存の配布済みイメージは自動では置き換わりません。

`context/` は生成物で、Git の管理対象外です。PlantUML のアップデート時はバージョン付き JAR と `prepare.ps1` のファイル名を合わせて更新します。
