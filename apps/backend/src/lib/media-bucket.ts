// 直接讀寫商品圖的儲存空間：縮圖要放在原圖旁邊、用固定檔名，Medusa 的檔案模組做不到。
// 環境變數和 medusa-config.ts 的檔案模組同一組。
import {
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3"
import { MedusaError } from "@medusajs/framework/utils"

// 和 medusa-config.ts 檔案模組相同，縮圖檔名固定不會變內容
const CACHE_CONTROL = "public, max-age=31536000, immutable"

type Storage = { client: S3Client; fileUrl: string; bucket: string }

/** 讀環境變數建立連線；缺任何一個回傳 null（本機沒設定時呼叫端直接跳過） */
function connect(env: NodeJS.ProcessEnv): Storage | null {
  const fileUrl = env.S3_FILE_URL
  const accessKeyId = env.S3_ACCESS_KEY_ID
  const secretAccessKey = env.S3_SECRET_ACCESS_KEY
  const bucket = env.S3_BUCKET
  const endpoint = env.S3_ENDPOINT
  const region = env.S3_REGION || "us-east-1"

  if (!fileUrl || !accessKeyId || !secretAccessKey || !bucket || !endpoint) {
    return null
  }

  const client = new S3Client({
    region,
    endpoint,
    forcePathStyle: true,
    credentials: { accessKeyId, secretAccessKey },
  })

  return { client, fileUrl, bucket }
}

/** 商品圖儲存桶的直接存取 */
export type MediaBucket = {
  fileUrl: string
  listKeys: () => Promise<Set<string>>
  getObject: (key: string) => Promise<Buffer>
  putObject: (key: string, body: Buffer, contentType: string) => Promise<void>
}

/** 商品圖儲存桶；沒設定時回傳 null */
export function createMediaBucket(
  env: NodeJS.ProcessEnv = process.env
): MediaBucket | null {
  const storage = connect(env)
  if (!storage) return null
  const { client, fileUrl, bucket } = storage

  const listKeys = async (): Promise<Set<string>> => {
    const keys = new Set<string>()
    let token: string | undefined

    do {
      const page = await client.send(
        new ListObjectsV2Command({ Bucket: bucket, ContinuationToken: token })
      )
      for (const item of page.Contents ?? []) {
        if (item.Key) keys.add(item.Key)
      }
      token = page.IsTruncated ? page.NextContinuationToken : undefined
    } while (token)

    return keys
  }

  const getObject = async (key: string): Promise<Buffer> => {
    const result = await client.send(
      new GetObjectCommand({ Bucket: bucket, Key: key })
    )
    const bytes = await result.Body?.transformToByteArray()
    if (!bytes) {
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        "儲存桶回傳的檔案是空的"
      )
    }
    return Buffer.from(bytes)
  }

  const putObject = async (
    key: string,
    body: Buffer,
    contentType: string
  ): Promise<void> => {
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        CacheControl: CACHE_CONTROL,
        ACL: "public-read",
      })
    )
  }

  return { fileUrl, listKeys, getObject, putObject }
}
