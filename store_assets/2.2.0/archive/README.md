# 2.2.0-Store-01 交付快照

[返回物料索引](../../README.md) · [本版详情](../README.md)

固定提交 `0910993390cbb00b6db8ae4f0b6ae554e11d7df7`。使用仓库根目录的 Git 历史恢复原始预览、图标、发布说明和该版物料，避免重复保存整套位图。在空的输出位置生成以下文件，不覆盖已有快照。

```sh
git archive --format=zip --output=TimeFlow-2.2.0-Store-01.zip 0910993390cbb00b6db8ae4f0b6ae554e11d7df7 store_assets/2.2.0 store_assets/store_listing_preview.html store_assets/app_icon_512x512.png store_assets/app_icon_master_1254.png release_notes.txt
```

解压到独立目录，打开其中的 `store_assets/store_listing_preview.html`。不引用工作区的当前预览。原版使用迁移前的文案和图片路径，成品未变。[排版源稿和无字底图](../source/README.md)在归档整理时补入，应随下一次快照保存。
