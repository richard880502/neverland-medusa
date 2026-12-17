/**
 * 商品詳情頁的「商品描述（含圖片）」編輯區塊。
 *
 * 背景：前台商品頁的「描述」分頁，優先讀取 `metadata.description_html`
 * 這個欄位當成 HTML 直接渲染（見 WordPress 外掛
 * templates/single-product-widget.php），只有這個欄位有值才會顯示圖片——
 * Medusa 內建的標準 Description 欄位是純文字，不支援 HTML/圖片。在這個
 * widget 出現以前，唯一的填法是去商品詳情頁的 Metadata 表格手動貼一段
 * HTML 字串，找圖片網址、打 `<img>` 標籤都要自己來。
 *
 * 這裡換成所見即所得編輯器（TipTap），插入圖片直接呼叫 Medusa 既有的
 * 檔案上傳 API（`sdk.admin.upload.create`，跟商品縮圖/圖庫用的是同一支
 * API），上傳完自動把回傳的網址包成 `<img>` 插進游標位置，不用使用者自己
 * 找網址、手寫標籤。存檔一樣是寫回 `metadata.description_html`——前台完全
 * 不需要改，因為讀取邏輯早就支援這個欄位了。
 */

import { useEffect, useRef, useState } from "react"
import { defineWidgetConfig } from "@medusajs/admin-sdk"
import {
  Button,
  Container,
  Heading,
  IconButton,
  Input,
  Text,
  toast,
} from "@medusajs/ui"
import { Link, ListBullet, Photo } from "@medusajs/icons"
import { useQueryClient } from "@tanstack/react-query"
import type { AdminProduct, DetailWidgetProps } from "@medusajs/types"
import { EditorContent, useEditor, type Editor } from "@tiptap/react"

import { sdk } from "../lib/sdk"
import { descriptionEditorExtensions } from "../lib/description-editor-extensions"
import {
  DESCRIPTION_LINK_PRESETS,
  normalizeLinkUrl,
} from "../lib/description-link-presets"

const ProductDescriptionEditorWidget = ({
  data: product,
}: DetailWidgetProps<AdminProduct>) => {
  const queryClient = useQueryClient()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [isUploading, setIsUploading] = useState(false)
  const [isDirty, setIsDirty] = useState(false)
  // 目前是否選到圖片、那張圖的 href。TipTap v3 的 useEditor 預設不會在每次
  // 游標移動時重新渲染，所以「圖片連結」按鈕能不能按要靠這兩個狀態觸發更新。
  const [isImageSelected, setIsImageSelected] = useState(false)
  const [selectedImageHref, setSelectedImageHref] = useState<string | null>(
    null
  )
  const [isLinkPanelOpen, setIsLinkPanelOpen] = useState(false)
  const [linkUrl, setLinkUrl] = useState("")

  const initialHtml =
    (product.metadata?.description_html as string | undefined) ?? ""

  // 游標／選取變動時重新算一次目前圖片的 href；游標離開圖片就把面板收起來，
  // 避免對錯誤的節點下 updateAttributes。
  // 用回呼傳進來的 editor：這個函式在 useEditor 建立時就被記住，外面的
  // `editor` 變數那時還是 null。
  const syncImageLinkState = (current: Editor) => {
    if (!current.isActive("image")) {
      setIsImageSelected(false)
      setSelectedImageHref(null)
      setIsLinkPanelOpen(false)
      return
    }
    setIsImageSelected(true)
    setSelectedImageHref(
      (current.getAttributes("image").href as string | null) ?? null
    )
  }

  const editor = useEditor({
    extensions: descriptionEditorExtensions(),
    content: initialHtml,
    onUpdate: ({ editor: current }) => {
      setIsDirty(true)
      syncImageLinkState(current)
    },
    onSelectionUpdate: ({ editor: current }) => {
      syncImageLinkState(current)
    },
  })

  // 商品資料重新整理（例如另一個分頁存檔後這裡的 query 被 invalidate）時，
  // 讓編輯器內容跟著同步，避免顯示舊內容卻讓使用者以為那是目前存檔的版本。
  useEffect(() => {
    if (editor && !isDirty) {
      editor.commands.setContent(initialHtml)
    }
  }, [initialHtml, editor, isDirty])

  const handleInsertImageClick = () => {
    fileInputRef.current?.click()
  }

  const handleFileSelected = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file || !editor) {
      return
    }

    setIsUploading(true)
    try {
      const { files } = await sdk.admin.upload.create({ files: [file] })
      const url = files[0]?.url
      if (url) {
        // 如果游標還停在清單項目裡（例如剛點過項目符號/編號清單按鈕），
        // 直接插入圖片會把圖片塞進清單裡、順帶生出一個空的清單項目在前面
        // ——前台會多出使用者沒打的「1.」「2.」編號。插入前先跳出清單。
        let chain = editor.chain().focus()
        if (editor.isActive("listItem")) {
          chain = chain.liftListItem("listItem")
        }
        chain.setImage({ src: url, alt: product.title }).run()
        setIsDirty(true)
      } else {
        toast.error("圖片上傳沒有回傳網址，請再試一次。")
      }
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "圖片上傳失敗，請再試一次。"
      )
    } finally {
      setIsUploading(false)
    }
  }

  // 點「圖片連結」：開面板時把目前圖片已有的 href 填進網址列
  const handleLinkButtonClick = () => {
    if (!editor) {
      return
    }
    if (isLinkPanelOpen) {
      setIsLinkPanelOpen(false)
      return
    }
    const attrs = editor.getAttributes("image")
    setLinkUrl((attrs?.href as string | null) ?? "")
    setIsLinkPanelOpen(true)
  }

  const handleApplyLink = (input: string) => {
    if (!editor) {
      return
    }
    const url = normalizeLinkUrl(input)
    if (!url) {
      toast.error("網址格式不對，請貼完整網址或 @IG帳號")
      return
    }
    editor.chain().focus().updateAttributes("image", { href: url }).run()
    setIsDirty(true)
    setIsLinkPanelOpen(false)
  }

  const handleRemoveLink = () => {
    if (!editor) {
      return
    }
    editor.chain().focus().updateAttributes("image", { href: null }).run()
    setIsDirty(true)
    setIsLinkPanelOpen(false)
  }

  const handleSave = async () => {
    if (!editor) {
      return
    }

    setIsSaving(true)
    try {
      await sdk.admin.product.update(product.id, {
        metadata: {
          ...product.metadata,
          description_html: editor.getHTML(),
        },
      })
      setIsDirty(false)
      toast.success("商品描述已儲存。")
      // 只到 "products" 這一層（不含 "detail"/id）：Medusa 後台商品詳情頁
      // 實際用的 query key 是 ["products", "detail", id, ...]，React Query
      // 的 invalidateQueries 是前綴比對，["products", product.id] 對不上這個
      // 形狀，之前存檔後完全沒清到快取，要等 90 秒的全域 staleTime 自然過期
      // 才會看到新值（見 @medusajs/dashboard 的 query-key-factory.ts／
      // query-client.ts）。只到 "products" 能同時吃到列表跟詳情頁。
      queryClient.invalidateQueries({ queryKey: ["products"] })
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "儲存失敗，請再試一次。"
      )
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <Heading level="h2">商品描述（含圖片）</Heading>
        <Button
          size="small"
          variant="primary"
          disabled={!isDirty || isSaving}
          isLoading={isSaving}
          onClick={handleSave}
        >
          儲存
        </Button>
      </div>

      <div className="px-6 py-4">
        <Text size="small" className="text-ui-fg-subtle mb-4">
          前台商品頁「描述」分頁會直接顯示這裡的內容（含圖片）。留空則會改顯示標準
          Description 欄位的純文字。點選圖片後按「圖片連結」可以加上 IG 等網址，前台
          會用新分頁開啟。
        </Text>

        <div className="flex items-center gap-x-1 border rounded-t-md border-ui-border-base bg-ui-bg-subtle px-2 py-1">
          <Button
            type="button"
            size="small"
            variant="transparent"
            disabled={!editor}
            onClick={() => editor?.chain().focus().toggleBold().run()}
          >
            <span className="font-bold">B</span>
          </Button>
          <IconButton
            type="button"
            size="small"
            variant="transparent"
            aria-label="項目符號清單"
            disabled={!editor}
            onClick={() => editor?.chain().focus().toggleBulletList().run()}
          >
            <ListBullet />
          </IconButton>
          <Button
            type="button"
            size="small"
            variant="transparent"
            disabled={!editor}
            onClick={() => editor?.chain().focus().toggleOrderedList().run()}
          >
            1.
          </Button>
          <div className="w-px h-5 bg-ui-border-base mx-1" />
          <Button
            type="button"
            size="small"
            variant="transparent"
            disabled={!editor}
            onClick={() => editor?.chain().focus().setTextAlign("left").run()}
          >
            左
          </Button>
          <Button
            type="button"
            size="small"
            variant="transparent"
            disabled={!editor}
            onClick={() => editor?.chain().focus().setTextAlign("center").run()}
          >
            中
          </Button>
          <Button
            type="button"
            size="small"
            variant="transparent"
            disabled={!editor}
            onClick={() => editor?.chain().focus().setTextAlign("right").run()}
          >
            右
          </Button>
          <div className="w-px h-5 bg-ui-border-base mx-1" />
          <IconButton
            type="button"
            size="small"
            variant="transparent"
            aria-label="插入圖片"
            disabled={!editor || isUploading}
            isLoading={isUploading}
            onClick={handleInsertImageClick}
          >
            <Photo />
          </IconButton>
          <IconButton
            type="button"
            size="small"
            variant="transparent"
            aria-label="圖片連結"
            disabled={!editor || !isImageSelected}
            onClick={handleLinkButtonClick}
          >
            <Link />
          </IconButton>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleFileSelected}
          />
        </div>

        {isLinkPanelOpen && isImageSelected && (
          <div className="flex flex-wrap items-center gap-2 border border-ui-border-base bg-ui-bg-subtle px-2 py-2">
            {DESCRIPTION_LINK_PRESETS.map((preset) => (
              <Button
                key={preset.url}
                type="button"
                size="small"
                variant="secondary"
                onClick={() => handleApplyLink(preset.url)}
              >
                {preset.label}
              </Button>
            ))}
            <Input
              size="small"
              className="flex-1 min-w-[200px]"
              value={linkUrl}
              placeholder="貼上網址，或輸入 @IG帳號"
              onChange={(event) => setLinkUrl(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault()
                  handleApplyLink(linkUrl)
                }
              }}
            />
            <Button
              type="button"
              size="small"
              variant="primary"
              onClick={() => handleApplyLink(linkUrl)}
            >
              套用
            </Button>
            {selectedImageHref && (
              <Button
                type="button"
                size="small"
                variant="secondary"
                onClick={handleRemoveLink}
              >
                移除連結
              </Button>
            )}
            <Button
              type="button"
              size="small"
              variant="transparent"
              onClick={() => setIsLinkPanelOpen(false)}
            >
              取消
            </Button>
          </div>
        )}

        <EditorContent
          editor={editor}
          className="nvmd-description-editor border border-t-0 rounded-b-md border-ui-border-base px-3 py-2 min-h-[180px] prose prose-sm max-w-none"
        />
      </div>
    </Container>
  )
}

export const config = defineWidgetConfig({
  zone: "product.details.after",
})

export default ProductDescriptionEditorWidget
