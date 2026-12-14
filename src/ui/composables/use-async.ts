import { ref, type Ref } from 'vue'
import { messageFor } from '../lib/messages'

// 読み込み中・失敗・結果の 3 つをまとめて持つ
export function useAsync<T>(task: () => Promise<T>) {
  const data = ref<T | null>(null) as Ref<T | null>
  const loading = ref(false)
  const error = ref<string | null>(null)

  let latest = 0

  // 続けて呼ばれたときは最後の呼び出しの結果だけを採る（遅れて届いた古い結果で上書きしない）
  async function run(): Promise<void> {
    const call = ++latest
    loading.value = true
    error.value = null
    try {
      const result = await task()
      if (call === latest) data.value = result
    } catch (e) {
      if (call === latest) error.value = messageFor(e)
    } finally {
      if (call === latest) loading.value = false
    }
  }

  return { data, loading, error, run }
}
