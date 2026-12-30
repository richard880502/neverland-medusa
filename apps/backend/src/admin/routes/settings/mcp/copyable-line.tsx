import { SquareTwoStack } from "@medusajs/icons"
import { IconButton, Text, toast } from "@medusajs/ui"

export function CopyableLine({ value }: { value: string }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      toast.success("已複製")
    } catch {
      toast.error("複製失敗，請手動選取文字")
    }
  }

  return (
    <div className="bg-ui-bg-subtle flex items-center justify-between gap-x-2 rounded-md border px-3 py-1.5">
      <Text size="small" className="font-mono break-all">
        {value}
      </Text>
      <IconButton
        size="small"
        variant="transparent"
        type="button"
        aria-label="複製"
        onClick={() => void copy()}
      >
        <SquareTwoStack />
      </IconButton>
    </div>
  )
}
