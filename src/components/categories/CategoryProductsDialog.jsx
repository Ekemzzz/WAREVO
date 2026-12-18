import { PackageOpen } from 'lucide-react'

import { ProductCell, StatusBadge } from '@/components/common'
import { formatCurrency, formatNumber } from '@/utils/format'

function Metric({ label, value, tone = 'text-ink' }) {
  return (
    <div className="rounded-lg border border-edge bg-base/40 px-3 py-2">
      <p className="text-[11px] uppercase tracking-wider text-mute/70">{label}</p>
      <p className={`mt-0.5 text-sm font-semibold ${tone}`}>{value}</p>
    </div>
  )
}


//  * The products filed under one category.
//  *
//  * Read-only by design, editing an SKU belongs to the Products page, so this
//  * dialog lists, totals and hands off. Rows come straight from the catalog, which
//  * is why the header figures always match the category card.
//  * The page wraps it in a Modal and owns the footer.
 
export function CategoryProductsDialog({ category, products = [], onEditProduct }) {
  if (!category) return null

  const units = products.reduce((sum, product) => sum + product.quantity, 0)
  const cost = products.reduce((sum, product) => sum + product.quantity * product.costPrice, 0)
  const retail = products.reduce((sum, product) => sum + product.quantity * product.sellingPrice, 0)
  const low = products.filter((product) => product.status === 'low').length
  const out = products.filter((product) => product.status === 'out').length

  return (
    <div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Metric label="SKUs" value={formatNumber(products.length)} />
        <Metric label="Units on hand" value={formatNumber(units)} />
        <Metric label="At cost" value={formatCurrency(cost)} />
        <Metric label="Retail" value={formatCurrency(retail)} tone="text-accent" />
      </div>

      {products.length === 0 ? (
        <div className="mt-4 flex items-center gap-3 rounded-xl border border-dashed border-edge bg-card/40 px-4 py-6">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-accent/10 text-accent">
            <PackageOpen className="h-5 w-5" />
          </span>
          <div>
            <p className="text-sm font-medium text-ink">Nothing is filed under {category.name}</p>
            <p className="mt-0.5 text-xs text-mute">
              It is safe to delete this category, no product would be orphaned.
            </p>
          </div>
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-edge text-[11px] uppercase tracking-wider text-mute">
                <th className="px-3 py-2.5 font-semibold">Product</th>
                <th className="px-3 py-2.5 font-semibold">Location</th>
                <th className="px-3 py-2.5 text-right font-semibold">Available</th>
                <th className="px-3 py-2.5 text-right font-semibold">Value</th>
                <th className="px-3 py-2.5 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {products.map((product) => (
                <tr
                  key={product.id}
                  className="border-b border-edge/60 transition-colors last:border-b-0 hover:bg-white/[0.03]"
                >
                  <td className="px-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => onEditProduct?.(product)}
                      title={`Edit ${product.name}`}
                      className="min-w-0 rounded-lg text-left transition-colors hover:text-teal-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/40"
                    >
                      <ProductCell
                        name={product.name}
                        category={product.category}
                        sku={product.sku}
                        variant={product.variant}
                        variants={product.variants}
                        image={product.image}
                        showSku
                        size="sm"
                      />
                    </button>
                  </td>
                  <td className="px-3 py-2.5 text-xs text-mute">{product.warehouse}</td>
                  <td className="px-3 py-2.5 text-right">
                    <span
                      className={
                        product.quantity === 0
                          ? 'font-semibold text-danger'
                          : 'font-semibold text-ink'
                      }
                    >
                      {formatNumber(product.quantity)}
                    </span>
                    <p className="text-[11px] text-mute/70">
                      reorder at {product.reorderPoint}
                    </p>
                  </td>
                  <td className="px-3 py-2.5 text-right font-medium text-ink/80">
                    {formatCurrency(product.quantity * product.costPrice)}
                  </td>
                  <td className="px-3 py-2.5">
                    <StatusBadge status={product.status} />
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-edge text-xs text-mute">
                <td className="px-3 py-2.5" colSpan={2}>
                  {low + out > 0
                    ? `${low} low · ${out} out of stock, the rest are healthy`
                    : 'Every SKU in this category is above its threshold'}
                </td>
                <td className="px-3 py-2.5 text-right font-semibold text-ink">
                  {formatNumber(units)}
                </td>
                <td className="px-3 py-2.5 text-right font-semibold text-ink">
                  {formatCurrency(cost)}
                </td>
                <td className="px-3 py-2.5" />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  )
}
