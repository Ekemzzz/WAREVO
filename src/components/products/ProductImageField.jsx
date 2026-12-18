import { useRef, useState } from 'react'
import { ImagePlus, Trash2 } from 'lucide-react'

import { Button, Input, Thumb } from '@/components/common'

// Data URLs live in the row, which is fine for the demo but must not reach
// Supabase — the storage step replaces this with a bucket upload that stores the
// returned path. The cap keeps that swap honest about what it has to handle.
const MAX_BYTES = 1.5 * 1024 * 1024

const label = (bytes) => `${(bytes / 1024).toFixed(0)} KB`


//  Product image picker: upload a file or paste a direct link.
 
//   Reusable by any form that stores an image against a record. It reports the
//  value as a string (data URL or http(s) URL) through `onChange`, so the caller
//  never has to know how the picture got there, and it keeps its own read/write
//  complaint separate from the form's server-side validation errors.
 
export function ProductImageField({
  value,
  onChange,
  error,
  name = 'this product',
  category,
  label = 'Product image',
}) {
  const fileRef = useRef(null)
  const [notice, setNotice] = useState(null)

  const apply = (next) => {
    setNotice(null)
    onChange(next)
  }

  const readFile = (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setNotice('Pick an image file (PNG, JPG, WebP or SVG).')
      return
    }
    if (file.size > MAX_BYTES) {
      setNotice(`${file.name} is ${label(file.size)}, keep it under ${label(MAX_BYTES)}.`)
      return
    }
    const reader = new FileReader()
    reader.onload = () => apply(String(reader.result))
    reader.onerror = () => setNotice('That file could not be read. Try another one.')
    reader.readAsDataURL(file)
  }

  return (
    <div className="sm:col-span-2">
      <span className="text-sm font-medium text-ink/90">{label}</span>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        onChange={readFile}
        className="hidden"
        tabIndex={-1}
        aria-hidden="true"
      />
      <div className="mt-2 flex flex-wrap items-start gap-4 rounded-xl border border-edge bg-base/60 p-3">
        <Thumb
          name={name}
          category={category}
          src={value || undefined}
          size="xl"
          className="border border-edge"
        />

        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => fileRef.current?.click()}
            >
              <ImagePlus className="h-3.5 w-3.5" />
              Upload
            </Button>
            {value && (
              <Button variant="ghost" size="sm" onClick={() => apply('')}>
                <Trash2 className="h-3.5 w-3.5" />
                Remove
              </Button>
            )}
          </div>

          <Input
            aria-label={`${label} link`}
            value={/^https?:\/\//i.test(value) ? value : ''}
            onChange={(event) => apply(event.target.value.trim())}
            placeholder="…or paste a direct image link"
            className="h-8 text-xs"
          />

          <p className="text-xs text-mute/70">
            {value && !/^https?:\/\//i.test(value)
              ? 'Uploaded file, stored inline until Supabase Storage is connected.'
              : 'Optional. PNG, JPG, WebP or SVG up to 1.5 MB.'}
          </p>
        </div>
      </div>

      {error ? (
        <p className="mt-1.5 text-xs text-danger">{error}</p>
      ) : notice ? (
        <p className="mt-1.5 text-xs text-danger">{notice}</p>
      ) : null}
    </div>
  )
}
