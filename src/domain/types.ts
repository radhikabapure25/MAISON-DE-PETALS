export type Role = 'CUSTOMER' | 'SELLER' | 'ADMIN';

export type FulfillmentType = 'READY_TO_SHIP' | 'MADE_TO_ORDER';

export type GiftBoxSizeSlot = 'TINY' | 'SMALL' | 'MEDIUM' | 'LARGE';

export type ShippingMode = 'CONSOLIDATED' | 'SPLIT';

export type PaymentMethod = 'PREPAID_RAZORPAY' | 'HYBRID_30_70' | 'COD';

export type PaymentRail =
  | 'GPAY'
  | 'PHONEPE'
  | 'PAYTM'
  | 'UPI_ID'
  | 'CARD'
  | 'NETBANKING'
  | 'WALLET'
  | 'EMI'
  | 'RAZORPAY_EXPRESS'
  | 'COD';

export type OrderStatus = 'CONFIRMED' | 'CRAFTING' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED';

export type ProductCategory =
  | 'Bouquets'
  | 'Crochet'
  | 'Ceramics & Candles'
  | 'Hampers'
  | 'Keepsakes';

export type ThreeDModelType =
  | 'satin_bouquet'
  | 'ceramic_mug'
  | 'soy_candle'
  | 'crochet_daisy'
  | 'photo_frame'
  | 'incense_holder';

export interface VendorDetails {
  studioName: string;
  artisanLead: string;
  city: string;
  state: string;
  pickupPincode: string;
  establishedYear: number;
  craftSpecialty: string;
  batchStyle: string;
  packagingNote: string;
  gstVerified: boolean;
}

export interface CustomizationSchema {
  allowEngraving?: boolean;
  maxEngravingChars?: number;
  allowGiftNote?: boolean;
  maxGiftNoteChars?: number;
  ribbonColors?: string[];
  allowPhotoUpload?: boolean;
  maxPhotoSizeMb?: number;
}

export interface CustomizationPayload {
  engravingText?: string;
  giftNote?: string;
  ribbonColor?: string;
  boxShape?: string;
  boxArt?: string;
  boxTitle?: string;
  boxSubtitle?: string;
  uploadedPhotoName?: string;
  uploadedPhotoDataUrl?: string;
  photoMagicVerified?: boolean;
}

export interface ProductVariant {
  id: string;
  label: string;
  priceInr: number;
  weightGrams: number;
  stockQty: number;
}

export interface Product {
  id: string;
  slug: string;
  sellerId: string;
  sellerName: string;
  pickupPincode: string;
  vendorDetails?: VendorDetails;
  title: string;
  subtitle: string;
  description: string;
  category: ProductCategory;
  imageUrl: string;
  galleryImages?: string[];
  material?: string;
  dimensions?: string;
  careInstructions?: string;
  fulfillmentType: FulfillmentType;
  craftingLeadDays: number;
  giftBoxEligible: boolean;
  giftBoxSizeSlot: GiftBoxSizeSlot;
  isCustomizable: boolean;
  customizationSchema: CustomizationSchema;
  model3DType: ThreeDModelType;
  variants: ProductVariant[];
  rating: number;
  reviewCount: number;
  active: boolean;
}

export type AddressLabelType = 'HOME' | 'WORK' | 'OTHER';

export type PinPrecisionSource = 'GPS' | 'MAP_PIN' | 'PINCODE_CENTER';

export interface GeoCoordinates {
  lat: number;
  lng: number;
}

export interface DeliveryAddress {
  recipientName: string;
  phone: string;
  alternatePhone?: string;
  addressType: AddressLabelType;
  flatOrHouse: string;
  streetArea: string;
  landmark: string;
  locality: string;
  city: string;
  state: string;
  pincode: string;
  deliveryInstructions?: string;
  lat: number;
  lng: number;
  pinSource: PinPrecisionSource;
  formattedPinAddress?: string;
}

export interface SavedAddressRecord extends DeliveryAddress {
  id: string;
  isDefault: boolean;
  createdAtLabel?: string;
}

export interface CartLineItem {
  compositeKey: string;
  productId: string;
  variantId: string;
  variantLabel: string;
  title: string;
  imageUrl: string;
  sellerId: string;
  sellerName: string;
  unitPriceInr: number;
  weightGrams: number;
  quantity: number;
  fulfillmentType: FulfillmentType;
  craftingLeadDays: number;
  isCustomizable: boolean;
  giftBoxGroupId: string | null;
  giftBoxName?: string;
  customizationPayload: CustomizationPayload;
}

export interface PinCodeServiceability {
  pincode: string;
  serviceable: boolean;
  city: string;
  state: string;
  courierName: string;
  transitDays: number;
  codAvailable: boolean;
  baseShippingInr: number;
  cached?: boolean;
  message?: string;
}

export interface StorePolicy {
  allowHybridDeposit: boolean;
  hybridMinOrderInr: number;
  hybridDepositPercent: number;
  freeShippingThresholdInr: number;
}

export interface FulfillmentEvaluation {
  subtotalInr: number;
  totalWeightGrams: number;
  isMixedCart: boolean;
  hasReadyToShip: boolean;
  hasMadeToOrder: boolean;
  hasCustomizableOrGiftBox: boolean;
  codEligible: boolean;
  codBlockedReason: string | null;
  hybridEligible: boolean;
  hybridDepositInr: number;
  hybridCodBalanceInr: number;
  consolidated: {
    shippingFeeInr: number;
    maxLeadDays: number;
    estimatedDateIso: string;
    estimatedDateLabel: string;
  };
  split: {
    shippingFeeInr: number;
    readyToShipDateLabel: string | null;
    madeToOrderDateLabel: string | null;
  };
  activeShippingFeeInr: number;
  grandTotalInr: number;
}

export interface ActorContext {
  userId: string;
  email?: string;
  authProvider?: 'google' | 'github' | 'credentials' | 'otp';
  activeSubAdminEmails?: string[];
  roles: Role[];
  sellerApproved: boolean;
  emailVerified: boolean;
}

export interface SubAdminRecord {
  id: string;
  email: string;
  displayName: string;
  roleLabel: string;
  active: boolean;
  addedBy: string;
  addedAtIso: string;
}

export interface UserProfileRecord {
  uid: string;
  displayName: string;
  email: string;
  roles: Role[];
  sellerApproved: boolean;
  sellerStudioName?: string;
  pickupPincode?: string;
}

export interface OrderRecord {
  id: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  destPincode: string;
  deliveryAddress?: DeliveryAddress;
  shippingMode: ShippingMode;
  hasCustomizableItems: boolean;
  codEligible: boolean;
  paymentMethod: PaymentMethod;
  totalInr: number;
  upfrontPaidInr: number;
  codBalanceInr: number;
  itemCount: number;
  itemSummary: string;
  sellerIds: string[];
  estimatedDeliveryText: string;
  status: OrderStatus;
  createdAtLabel: string;
}

export interface CorporateQuoteRecord {
  id: string;
  requesterId: string;
  companyName: string;
  contactName: string;
  occasion: string;
  quantity: number;
  budgetPerBoxInr: number;
  deliveryPincode: string;
  notes: string;
  status: 'NEW' | 'REVIEWING' | 'QUOTED' | 'CLOSED';
  createdAtLabel: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  modelUsed?: string;
  timestamp: string;
}

export interface MapsGroundingPlace {
  title: string;
  uri: string;
  reviewSnippets?: string[];
}

export interface MapsGroundingResult {
  text: string;
  places: MapsGroundingPlace[];
}
