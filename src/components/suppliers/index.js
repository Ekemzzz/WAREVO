// Supplier composites: the record view, the form, the table columns and the guarded
// delete dialog, plus the small badges they are built from. Import from here, as with
// components/common, components/categories and components/purchases.
export { DeleteSupplierDialog } from './DeleteSupplierDialog'
export { SupplierCard } from './SupplierCard'
export { SupplierDetail } from './SupplierDetail'
export { SupplierForm, toSupplierFormState, toSupplierPayload } from './SupplierForm'
export { buildSupplierColumns } from './supplierColumns'
export {
  ContactRoutes,
  DeliveryBadge,
  Figure,
  GapBadges,
  MeterBar,
  SupplierStatusBadge,
  leadTimeStory,
  onTimeStory,
} from './supplierMeta'
