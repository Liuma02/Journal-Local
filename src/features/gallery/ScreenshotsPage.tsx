import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ImageIcon } from 'lucide-react'
import { PageHeader } from '@/components/layout/AppShell'
import { Button, EmptyState, ErrorNotice, GlassCard, Select, Skeleton } from '@/components/ui'
import { useAsync } from '@/hooks/useAsync'
import { fetchGallery, type GalleryFilter } from '@/services/gallery'
import { SCREENSHOT_STAGES, STAGE_LABELS } from '@/types/domain'
import { GalleryGrid } from './GalleryGrid'

const PAGE = 24

/** Every picture uploaded to a trade or extracted from a PowerPoint import, newest first. */
export function ScreenshotsPage() {
  const [filter, setFilter] = useState<GalleryFilter | ''>('')
  const [count, setCount] = useState(PAGE)
  const images = useAsync(() => fetchGallery({ limit: count + 1, filter: filter || undefined }), [count, filter])
  const list = (images.data ?? []).slice(0, count)
  const more = (images.data?.length ?? 0) > count

  return (
    <>
      <PageHeader
        title="Screenshots"
        description="Pictures from your trades and PowerPoint imports, newest first"
        actions={
          <div className="w-52">
            <Select
              aria-label="Filter pictures"
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value as GalleryFilter | '')
                setCount(PAGE)
              }}
            >
              <option value="">All pictures</option>
              <option value="import">PowerPoint import</option>
              <option value="trade">All trade pictures</option>
              {SCREENSHOT_STAGES.map((s) => (
                <option key={s} value={s}>
                  {STAGE_LABELS[s]}
                </option>
              ))}
            </Select>
          </div>
        }
      />
      {images.error ? (
        <ErrorNotice error={images.error} onRetry={images.reload} />
      ) : images.loading && !list.length ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="aspect-video" />
          ))}
        </div>
      ) : list.length ? (
        <>
          <GalleryGrid images={list} className="grid-cols-2 md:grid-cols-3 xl:grid-cols-4" />
          {more && (
            <div className="mt-5 flex justify-center">
              <Button variant="secondary" onClick={() => setCount((c) => c + PAGE)} disabled={images.loading}>
                Show more
              </Button>
            </div>
          )}
        </>
      ) : (
        <GlassCard>
          <EmptyState icon={ImageIcon} title={filter ? 'No pictures match this filter' : 'No pictures yet'} action={<Link to="/journal" className="text-sm text-accent hover:underline">Open the Journal</Link>}>
            Open a trade and add pictures in its Screenshots section. They will appear here.
          </EmptyState>
        </GlassCard>
      )}
    </>
  )
}
