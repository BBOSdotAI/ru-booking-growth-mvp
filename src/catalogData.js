// Catalog & Domain Helpers for 5 Vietnamese SME Industries + Dynamic Custom Brands

export const DEFAULT_BRAND_ID = 'still_saigon';

export const BRANDS = [
  {
    id: 'still_saigon',
    order: 1,
    industry: '1. Hotel — Boutique Hotel',
    industryLabel: 'Boutique Hotel',
    archetypeLabel: 'Lưu trú theo đêm',
    coverImage: '/assets/brand-still_saigon.jpg',
    shortName: 'The Still Saigon',
    name: 'The Still Saigon',
    tagline: 'Boutique hotel tại trung tâm Quận 1, TP.HCM',
    description: 'Boutique hotel tại trung tâm Quận 1, TP.HCM',
    location: 'Quận 1, TP.HCM',
    address: '42 Lý Tự Trọng, Phường Bến Nghé, Quận 1, TP.HCM',
    hotline: '028 3822 8899',
    faqNotes: 'Chính sách cơ bản: Check-in 14:00, check-out 12:00, buffet sáng, Wi-Fi và hồ bơi. Các yêu cầu phát sinh (đỗ xe, trẻ em đi cùng, nhận phòng sớm/trễ hoặc xuất hoá đơn VAT) sẽ được lễ tân xác nhận theo tình trạng thực tế.',
    target: 'Business travelers, couples, international tourists',
    archetype: 'ROOM_NIGHT',
    defaultConfirmMode: 'AUTO_INVENTORY',
    defaultRequireDeposit: 1,
    defaultDepositPercent: 30,
    defaultDepositFixedVnd: 0,
    weekendSurchargeRate: 0.15,
    policies: 'Check-in 14:00 • Check-out 12:00 • Buffet sáng • Wi-Fi • Hồ bơi • Phụ thu cuối tuần (T6, T7) +15%',
    actionLabel: 'Đặt phòng',
    unitLabel: 'đêm',
    accentColor: 'zinc',
    skus: [
      {
        code: 'HT001',
        name: 'Superior Queen',
        price: 1200000,
        unit: 'đêm',
        stock: 8,
        maxGuests: 2,
        features: ['Giường Queen', 'Yên tĩnh', 'Buffet sáng', 'Wi-Fi', 'Hồ bơi'],
        desc: 'Phòng tiêu chuẩn yên tĩnh cho khách công tác & cặp đôi, gồm buffet sáng.'
      },
      {
        code: 'HT002',
        name: 'Deluxe King',
        price: 1650000,
        unit: 'đêm',
        stock: 6,
        maxGuests: 2,
        features: ['Giường King', 'Bàn làm việc lớn', 'Cửa sổ thoáng', 'Trung tâm Q1', 'Buffet sáng', 'Wi-Fi'],
        desc: 'Phòng rộng giường King, bàn làm việc lớn, cửa sổ thoáng trung tâm Q1.'
      },
      {
        code: 'HT003',
        name: 'City View Suite',
        price: 2400000,
        unit: 'đêm',
        stock: 4,
        maxGuests: 3,
        features: ['Tầng cao toàn cảnh Sài Gòn', 'Phòng khách riêng', 'Bồn tắm nằm', 'City view', 'Buffet sáng', 'Hồ bơi'],
        desc: 'Suite tầng cao toàn cảnh Sài Gòn, phòng khách riêng & bồn tắm nằm.'
      },
      {
        code: 'HT004',
        name: 'Family Suite',
        price: 3200000,
        unit: 'đêm',
        stock: 2,
        maxGuests: 4,
        features: ['2 không gian ngủ riêng biệt', 'Tối đa 4 khách', 'Gia đình', 'Buffet sáng', 'Hồ bơi'],
        desc: 'Suite gia đình 2 không gian ngủ riêng biệt, tối đa 4 khách.'
      },
      {
        code: 'HT005',
        name: 'Romantic Stay Package',
        price: 2990000,
        unit: 'đêm (Theo lịch)',
        stock: 3,
        maxGuests: 2,
        isPackage: true,
        features: ['Trọn gói phòng Suite', 'Rượu vang', 'Hoa tươi trang trí kỷ niệm', 'Late check-out', 'Cặp đôi'],
        desc: 'Trọn gói phòng Suite + set rượu vang, hoa tươi trang trí kỷ niệm & late check-out.'
      }
    ]
  },
  {
    id: 'palm_retreat',
    order: 2,
    industry: '2. Hotel — Resort & Experience',
    industryLabel: 'Resort & Nghỉ dưỡng',
    archetypeLabel: 'Lưu trú & Trải nghiệm',
    coverImage: '/assets/brand-palm_retreat.jpg',
    shortName: 'The Palm Retreat',
    name: 'The Palm Retreat',
    tagline: 'Resort nghỉ dưỡng biển tại Phú Quốc',
    description: 'Resort nghỉ dưỡng biển tại Phú Quốc',
    location: 'Phú Quốc, Kiên Giang',
    address: 'Bãi Trường, Xã Dương Tơ, TP. Phú Quốc, Kiên Giang',
    hotline: '0297 399 6688',
    faqNotes: 'Xe đưa đón sân bay Phú Quốc 2 chiều miễn phí (cách sân bay 12 phút), có bãi biển riêng, hồ bơi vô cực và hỗ trợ nâng cấp Floating Breakfast / Sunset Dining.',
    target: 'Gia đình, honeymoon, nhóm bạn, khách nghỉ dưỡng',
    archetype: 'ROOM_NIGHT',
    defaultConfirmMode: 'AUTO_INVENTORY',
    defaultRequireDeposit: 1,
    defaultDepositPercent: 30,
    defaultDepositFixedVnd: 0,
    weekendSurchargeRate: 0,
    policies: 'Đón tiễn sân bay Phú Quốc • Hồ bơi vô cực • Bãi biển riêng • Hỗ trợ ghép gói trải nghiệm ẩm thực',
    actionLabel: 'Đặt nghỉ dưỡng',
    unitLabel: 'đêm',
    accentColor: 'emerald',
    skus: [
      {
        code: 'RS001',
        name: 'Ocean View Room',
        price: 2500000,
        unit: 'Đêm',
        stock: 10,
        maxGuests: 2,
        desc: 'Phòng hướng biển ban công rộng ngắm hoàng hôn Phú Quốc.'
      },
      {
        code: 'RS002',
        name: 'Private Pool Villa',
        price: 5900000,
        unit: 'Đêm',
        stock: 4,
        maxGuests: 4,
        desc: 'Biệt thự hồ bơi riêng biệt cho gia đình hoặc nhóm bạn nghỉ dưỡng.'
      },
      {
        code: 'RS003',
        name: 'Honeymoon Escape',
        price: 12900000,
        unit: '3N2Đ',
        stock: 3,
        maxGuests: 2,
        fixedNights: 2,
        isPackage: true,
        desc: 'Trọn gói 3N2Đ Villa + trang trí honeymoon + bữa tối lãng mạn bên biển.'
      },
      {
        code: 'RS004',
        name: 'Floating Breakfast',
        price: 650000,
        unit: '2 khách',
        stock: 8,
        maxGuests: 2,
        isAddon: true,
        desc: 'Khay bữa sáng nổi phục vụ riêng tại hồ bơi villa (dành cho 2 khách).'
      },
      {
        code: 'RS005',
        name: 'Sunset Dining',
        price: 1800000,
        unit: '2 khách',
        stock: 6,
        maxGuests: 2,
        isAddon: true,
        desc: 'Set menu hải sản BBQ ngắm hoàng hôn bãi biển riêng (dành cho 2 khách).'
      }
    ]
  },
  {
    id: 'serein_spa',
    order: 3,
    industry: '3. Spa — Beauty & Wellness',
    industryLabel: 'Spa & Wellness',
    archetypeLabel: 'Lịch dịch vụ theo giờ',
    coverImage: '/assets/brand-serein_spa.jpg',
    shortName: 'Serein Wellness Studio',
    name: 'Serein Wellness Studio',
    tagline: 'Spa chăm sóc da và trị liệu thư giãn tại Quận 3, TP.HCM',
    description: 'Spa chăm sóc da và trị liệu thư giãn tại Quận 3, TP.HCM',
    location: 'Quận 3, TP.HCM',
    address: '118 Tú Xương, Phường Võ Thị Sáu, Quận 3, TP.HCM',
    hotline: '028 3930 5566',
    faqNotes: 'Có chỗ đậu xe hơi trước sảnh, phòng VIP đôi cho cặp đôi, kỹ thuật viên nữ/nam chọn theo yêu cầu, không nhận tip bắt buộc.',
    target: 'Nhân viên văn phòng, khách hàng wellness, phụ nữ 25–45 tuổi',
    archetype: 'TIME_SLOT',
    defaultConfirmMode: 'AUTO_INVENTORY',
    defaultRequireDeposit: 1,
    defaultDepositPercent: 0,
    defaultDepositFixedVnd: 100000,
    weekendSurchargeRate: 0,
    slots: ['10:00', '11:30', '14:00', '16:00', '18:00', '19:30'],
    policies: 'Giữ lịch trước 15 phút • Phòng trị liệu riêng • Trà thảo mộc trước & sau buổi',
    actionLabel: 'Đặt lịch Spa',
    unitLabel: 'buổi',
    accentColor: 'amber',
    skus: [
      {
        code: 'SP001',
        name: 'Deep Cleansing Facial',
        price: 590000,
        unit: '60 phút',
        durationMinutes: 60,
        stock: 4,
        maxGuests: 2,
        desc: 'Làm sạch sâu lỗ chân lông, hút bã nhờn & cấp ẩm phục hồi da.'
      },
      {
        code: 'SP002',
        name: 'Hydration Facial',
        price: 890000,
        unit: '75 phút',
        durationMinutes: 75,
        stock: 4,
        maxGuests: 2,
        desc: 'Điện di tinh chất HA đa tầng giúp da căng bóng tức thì.'
      },
      {
        code: 'SP003',
        name: 'Aromatherapy Massage',
        price: 790000,
        unit: '90 phút',
        durationMinutes: 90,
        stock: 5,
        maxGuests: 2,
        desc: 'Massage thư giãn toàn thân với tinh dầu thiên nhiên giảm căng cơ.'
      },
      {
        code: 'SP004',
        name: 'Head & Shoulder Therapy',
        price: 390000,
        unit: '45 phút',
        durationMinutes: 45,
        stock: 5,
        maxGuests: 2,
        desc: 'Trị liệu cổ vai gáy & gội đầu dưỡng sinh cho dân văn phòng.'
      },
      {
        code: 'SP005',
        name: 'Full Body Reset',
        price: 1290000,
        unit: '120 phút',
        durationMinutes: 120,
        stock: 3,
        maxGuests: 2,
        desc: 'Liệu trình chuyên sâu 120 phút kết hợp đá nóng & chăm sóc da mặt.'
      },
      {
        code: 'SP006',
        name: 'Wellness Membership',
        price: 3500000,
        unit: '5 buổi',
        durationMinutes: 90,
        stock: 10,
        maxGuests: 1,
        isPackage: true,
        desc: 'Thẻ hội viên 5 buổi trị liệu linh hoạt (tiết kiệm 20% so với lẻ).'
      }
    ]
  },
  {
    id: 'nova_realty',
    order: 4,
    industry: '4. Bất động sản — Residential Sales',
    industryLabel: 'Bất động sản Bán',
    archetypeLabel: 'Lịch hẹn xem nhà',
    coverImage: '/assets/brand-nova_realty.jpg',
    shortName: 'Nova Habitat Realty',
    name: 'Nova Habitat Realty',
    tagline: 'Danh mục bất động sản nhà ở & đầu tư tại TP.HCM',
    description: 'Danh mục bất động sản nhà ở & đầu tư tại TP.HCM',
    location: 'Quận 4 • Quận 7 • Thảo Điền • Bình Thạnh • Thủ Đức',
    address: 'Tầng 12, Saigon Centre Tower 2, 67 Lê Lợi, Quận 1, TP.HCM',
    hotline: '0901 888 999',
    faqNotes: 'Miễn phí 100% phí dẫn xem nhà thực tế, hỗ trợ vay ngân hàng tối đa 70% giá trị tài sản (lãi suất ưu đãi 6,5%/năm), pháp lý sổ hồng từng căn.',
    target: 'Người mua nhà, nhà đầu tư, gia đình trẻ',
    archetype: 'VIEWING_APPOINTMENT',
    defaultConfirmMode: 'STAFF_APPROVAL',
    defaultRequireDeposit: 0,
    defaultDepositPercent: 0,
    defaultDepositFixedVnd: 0,
    weekendSurchargeRate: 0,
    slots: ['09:00', '10:30', '14:00', '16:00'],
    policies: 'Đặt lịch xem nhà thực tế 1-1 cùng chuyên viên • Hỗ trợ bảng tính vay ngân hàng & pháp lý sổ hồng',
    actionLabel: 'Đặt lịch xem nhà',
    unitLabel: 'lịch hẹn',
    accentColor: 'blue',
    skus: [
      {
        code: 'RE001',
        name: 'Căn hộ 1PN — Quận 4 (48m²)',
        price: 3200000000,
        unit: '48m² • Quận 4',
        area: '48m²',
        district: 'Quận 4',
        stock: 3,
        maxGuests: 4,
        desc: 'Căn hộ 1PN tầng trung view sông, sát cầu Calmette di chuyển Q1 trong 5 phút.'
      },
      {
        code: 'RE002',
        name: 'Căn hộ 2PN — Quận 7 (75m²)',
        price: 5100000000,
        unit: '75m² • Quận 7',
        area: '75m²',
        district: 'Quận 7',
        stock: 3,
        maxGuests: 4,
        desc: 'Căn góc 2PN Phú Mỹ Hưng, bàn giao full nội thất, sổ hồng sẵn sàng.'
      },
      {
        code: 'RE003',
        name: 'Căn hộ 3PN — Thảo Điền (110m²)',
        price: 8900000000,
        unit: '110m² • Thảo Điền',
        area: '110m²',
        district: 'Thảo Điền',
        stock: 2,
        maxGuests: 5,
        desc: '3PN ban công rộng view sông Sài Gòn, gần tuyến Metro Bến Thành – Suối Tiên.'
      },
      {
        code: 'RE004',
        name: 'Nhà phố — Bình Thạnh (85m²)',
        price: 12500000000,
        unit: '85m² • Bình Thạnh',
        area: '85m²',
        district: 'Bình Thạnh',
        stock: 2,
        maxGuests: 6,
        desc: 'Nhà phố 1 trệt 3 lầu hẻm xe hơi tránh, phù hợp vừa ở vừa mở văn phòng.'
      },
      {
        code: 'RE005',
        name: 'Biệt thự — Thủ Đức (250m²)',
        price: 28000000000,
        unit: '250m² • Thủ Đức',
        area: '250m²',
        district: 'Thủ Đức',
        stock: 2,
        maxGuests: 6,
        desc: 'Biệt thự đơn lập khu compound an ninh 24/7 có sân vườn riêng.'
      }
    ]
  },
  {
    id: 'urban_leasing',
    order: 5,
    industry: '5. Bất động sản — Rental & Commercial',
    industryLabel: 'Văn phòng & Cho thuê',
    archetypeLabel: 'Lịch hẹn khảo sát',
    coverImage: '/assets/brand-urban_leasing.jpg',
    shortName: 'Urban Space Leasing',
    name: 'Urban Space Leasing',
    tagline: 'Danh mục căn hộ dịch vụ, văn phòng & mặt bằng thương mại cho thuê',
    description: 'Danh mục căn hộ dịch vụ, văn phòng & mặt bằng thương mại cho thuê',
    location: 'Quận 1 • Quận 3 • Bình Thạnh • Phú Nhuận',
    address: '205 Nguyễn Văn Trỗi, Quận Phú Nhuận, TP.HCM',
    hotline: '028 3844 7788',
    faqNotes: 'Hợp đồng thuê tối thiểu 1 năm (căn hộ có thể linh hoạt 6 tháng), đặt cọc 2 tháng, hỗ trợ miễn phí 15–30 ngày fit-out và xuất hoá đơn VAT đầy đủ.',
    target: 'SME, startup, người thuê nhà, chủ cửa hàng',
    archetype: 'VIEWING_APPOINTMENT',
    defaultConfirmMode: 'STAFF_APPROVAL',
    defaultRequireDeposit: 0,
    defaultDepositPercent: 0,
    defaultDepositFixedVnd: 0,
    weekendSurchargeRate: 0,
    slots: ['09:30', '11:00', '14:30', '16:30'],
    policies: 'Khảo sát mặt bằng trực tiếp • Hỗ trợ báo giá fit-out, hợp đồng thuê linh hoạt 1–5 năm & xuất VAT',
    actionLabel: 'Đặt lịch khảo sát',
    unitLabel: 'lịch khảo sát',
    accentColor: 'violet',
    skus: [
      {
        code: 'RT001',
        name: 'Studio Apartment (35m²)',
        price: 9000000,
        unit: 'tháng • 35m²',
        area: '35m²',
        stock: 4,
        maxGuests: 2,
        desc: 'Căn hộ studio full nội thất trung tâm Bình Thạnh, dọn vào ở ngay.'
      },
      {
        code: 'RT002',
        name: 'Serviced Apartment (65m²)',
        price: 18000000,
        unit: 'tháng • 65m²',
        area: '65m²',
        stock: 3,
        maxGuests: 3,
        desc: 'Căn hộ dịch vụ 1PN+ bao gồm dọn phòng 3 lần/tuần & giữ xe máy.'
      },
      {
        code: 'RT003',
        name: 'Private Office (80m²)',
        price: 32000000,
        unit: 'tháng • 80m²',
        area: '80m²',
        stock: 3,
        maxGuests: 6,
        desc: 'Văn phòng riêng sức chứa 12–16 nhân sự tại Quận 3, sẵn máy lạnh & PCCC.'
      },
      {
        code: 'RT004',
        name: 'Retail Shopfront (120m²)',
        price: 45000000,
        unit: 'tháng • 120m²',
        area: '120m²',
        stock: 2,
        maxGuests: 6,
        desc: 'Mặt bằng kinh doanh mặt tiền 6m sầm uất, vỉa hè rộng để xe thoải mái.'
      },
      {
        code: 'RT005',
        name: 'Commercial Building (450m²)',
        price: 150000000,
        unit: 'tháng • 450m²',
        area: '450m²',
        stock: 2,
        maxGuests: 10,
        desc: 'Toà nhà văn phòng 5 tầng nguyên căn khu trung tâm, thang máy & hầm xe.'
      }
    ]
  }
];

export const PLATFORMS = [
  { id: 'telegram', label: 'Telegram', modeLabel: 'LIVE BOT THẬT', isLiveCapable: true },
  { id: 'zalo', label: 'Zalo OA', modeLabel: 'SIMULATOR (Chờ duyệt OA)', isLiveCapable: false },
  { id: 'whatsapp', label: 'WhatsApp', modeLabel: 'SIMULATOR (Chờ duyệt Meta)', isLiveCapable: false }
];

let customBrandByIdFn = null;
let customBrandsByRepFn = null;

export function registerCustomBrandLookup({ findById, listByRep }) {
  customBrandByIdFn = findById;
  customBrandsByRepFn = listByRep;
}

export function getBrand(brandId) {
  const staticFound = BRANDS.find((b) => b.id === brandId);
  if (staticFound) return staticFound;
  if (customBrandByIdFn && brandId) {
    const custom = customBrandByIdFn(brandId);
    if (custom) return custom;
  }
  return BRANDS[0];
}

export function getAllBrands(repId = 'main') {
  const customList = customBrandsByRepFn ? customBrandsByRepFn(repId) : [];
  return [...BRANDS, ...customList];
}

export function getSku(brandId, skuCode) {
  const brand = getBrand(brandId);
  return brand.skus.find((s) => s.code === skuCode) || null;
}

export function formatVnd(amount) {
  return `${Math.round(Number(amount || 0)).toLocaleString('vi-VN')}₫`;
}

export function formatPriceCompact(amount) {
  const num = Number(amount || 0);
  if (num >= 1_000_000_000) {
    const ty = num / 1_000_000_000;
    return `${Number.isInteger(ty) ? ty : ty.toFixed(1).replace('.', ',')} tỷ`;
  }
  if (num >= 1_000_000) {
    const tr = num / 1_000_000;
    return `${Number.isInteger(tr) ? tr : tr.toFixed(2).replace(/\.?0+$/, '').replace('.', ',')}tr`;
  }
  return formatVnd(num);
}

export function getTodayVnIso() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

export function getCurrentVnTimeHHMM() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).formatToParts(new Date());
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.hour}:${map.minute}`;
}

export function parseIsoDateUtc(dateStr) {
  const m = String(dateStr || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day) {
    return null;
  }
  return dt;
}

export function addDaysIso(dateStr, days) {
  const dt = parseIsoDateUtc(dateStr) || parseIsoDateUtc(getTodayVnIso());
  dt.setUTCDate(dt.getUTCDate() + Number(days || 0));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function diffNightsIso(checkInStr, checkOutStr) {
  const d1 = parseIsoDateUtc(checkInStr);
  const d2 = parseIsoDateUtc(checkOutStr);
  if (!d1 || !d2) return 1;
  const diff = Math.round((d2.getTime() - d1.getTime()) / 86_400_000);
  return diff > 0 ? diff : 1;
}

export function getUpcomingFridayIso(fromDateStr = getTodayVnIso()) {
  const dt = parseIsoDateUtc(fromDateStr);
  const dow = dt.getUTCDay();
  const delta = (5 - dow + 7) % 7;
  return addDaysIso(fromDateStr, delta);
}

export function getUpcomingTuesdayIso(fromDateStr = getTodayVnIso()) {
  const dt = parseIsoDateUtc(fromDateStr);
  const dow = dt.getUTCDay();
  let delta = (2 - dow + 7) % 7;
  if (delta === 0) delta = 7;
  return addDaysIso(fromDateStr, delta);
}

export function formatDateShortVi(dateStr) {
  const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return dateStr || '';
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function isWeekendNightIso(dateStr) {
  const dt = parseIsoDateUtc(dateStr);
  if (!dt) return false;
  const dow = dt.getUTCDay();
  return dow === 5 || dow === 6;
}
