import { Markdown } from '../Markdown'

interface ColumnDescriptionProps {
  description: string
  isGenerated?: boolean
}

/**
 * Column description cell. Written descriptions render as Markdown, like model
 * descriptions. Generated ones are a single plain sentence, so they stay plain
 * text: a Markdown block would push the auto badge onto a line of its own.
 */
export function ColumnDescription({ description, isGenerated = false }: ColumnDescriptionProps) {
  if (isGenerated) {
    return (
      <div className="text-sm column-description">
        {description}
        <span className="ml-1.5 text-[9px] text-[var(--text-muted)] opacity-60 font-medium uppercase">auto</span>
      </div>
    )
  }
  return (
    <div className="text-sm column-description">
      <Markdown content={description} />
    </div>
  )
}
