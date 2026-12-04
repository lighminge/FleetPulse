import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Edit3,
  MapPin,
  Plus,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useFleetStore } from '../store/useFleetStore';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import {
  formatVendorAddress,
  getDistrictsByCity,
  lookupPostalCode,
  parseLegacyAddress,
  TAIWAN_CITIES,
} from '../lib/taiwanPostal';
import type { Vendor } from '../types/fleet';

interface VendorFormState {
  name: string;
  taxId: string;
  nature: string;
  owner: string;
  contact: string;
  fax: string;
  phone1: string;
  phone2: string;
  postalCode: string;
  city: string;
  district: string;
  address1: string;
  postalCode2: string;
  city2: string;
  district2: string;
  address2: string;
  notes: string;
}

const EMPTY_VENDOR: VendorFormState = {
  name: '',
  taxId: '',
  nature: '',
  owner: '',
  contact: '',
  fax: '',
  phone1: '',
  phone2: '',
  postalCode: '',
  city: '',
  district: '',
  address1: '',
  postalCode2: '',
  city2: '',
  district2: '',
  address2: '',
  notes: '',
};

export function VendorsPage() {
  const vendors = useFleetStore((s) => s.vendors);
  const saveVendor = useFleetStore((s) => s.saveVendor);
  const deleteVendor = useFleetStore((s) => s.deleteVendor);

  const modalRef = useRef<HTMLDialogElement>(null);
  const modalTitleId = useId();

  const [keyword, setKeyword] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<VendorFormState>({ ...EMPTY_VENDOR });

  const [deleteTarget, setDeleteTarget] = useState<Vendor | null>(null);

  const districts1 = useMemo(() => getDistrictsByCity(form.city), [form.city]);
  const districts2 = useMemo(
    () => getDistrictsByCity(form.city2),
    [form.city2]
  );

  const filteredVendors = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    if (!q) return vendors;
    return vendors.filter((v) => {
      const fullAddr1 = formatVendorAddress({
        postalCode: v.postalCode,
        city: v.city,
        district: v.district,
        detail: v.address1,
      });
      const fullAddr2 = formatVendorAddress({
        postalCode: v.postalCode2,
        city: v.city2,
        district: v.district2,
        detail: v.address2,
      });
      return (
        (v.name || '').toLowerCase().includes(q) ||
        (v.taxId || '').toLowerCase().includes(q) ||
        (v.nature || '').toLowerCase().includes(q) ||
        (v.contact || '').toLowerCase().includes(q) ||
        (v.owner || '').toLowerCase().includes(q) ||
        fullAddr1.toLowerCase().includes(q) ||
        fullAddr2.toLowerCase().includes(q) ||
        (v.phone1 || '').toLowerCase().includes(q)
      );
    });
  }, [vendors, keyword]);

  useEffect(() => {
    const dialog = modalRef.current;
    if (!dialog) return;
    if (modalOpen && !dialog.open) {
      dialog.showModal();
    } else if (!modalOpen && dialog.open) {
      dialog.close();
    }
  }, [modalOpen]);

  // 編輯廠商視窗僅可由「X」或「取消」關閉，避免誤觸背景遺失輸入
  useEffect(() => {
    const dialog = modalRef.current;
    if (!dialog) return;

    const handleCancel = (e: Event) => {
      e.preventDefault();
    };
    const handleClose = () => {
      dialog.returnValue = '';
      setModalOpen(false);
    };
    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('close', handleClose);

    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('close', handleClose);
    };
  }, []);

  const openCreateModal = () => {
    setEditingId(null);
    setModalError(null);
    setForm({ ...EMPTY_VENDOR });
    setModalOpen(true);
  };

  const openEditModal = (vendor: Vendor) => {
    setEditingId(vendor.id);
    setModalError(null);

    // 若為既有結構化欄位則直接帶入，否則嘗試自動拆解舊版地址字串
    let city = vendor.city || '';
    let district = vendor.district || '';
    let postalCode = vendor.postalCode || '';
    let address1 = vendor.address1 || '';

    if (!city && !district && address1) {
      const parsed = parseLegacyAddress(address1);
      city = parsed.city;
      district = parsed.district;
      postalCode = parsed.postalCode || postalCode;
      address1 = parsed.detail;
    } else if (!postalCode && city && district) {
      postalCode = lookupPostalCode(city, district);
    }

    let city2 = vendor.city2 || '';
    let district2 = vendor.district2 || '';
    let postalCode2 = vendor.postalCode2 || '';
    let address2 = vendor.address2 || '';

    if (!city2 && !district2 && address2) {
      const parsed2 = parseLegacyAddress(address2);
      city2 = parsed2.city;
      district2 = parsed2.district;
      postalCode2 = parsed2.postalCode || postalCode2;
      address2 = parsed2.detail;
    } else if (!postalCode2 && city2 && district2) {
      postalCode2 = lookupPostalCode(city2, district2);
    }

    setForm({
      name: vendor.name || '',
      taxId: vendor.taxId || '',
      nature: vendor.nature || '',
      owner: vendor.owner || '',
      contact: vendor.contact || '',
      fax: vendor.fax || '',
      phone1: vendor.phone1 || '',
      phone2: vendor.phone2 || '',
      postalCode,
      city,
      district,
      address1,
      postalCode2,
      city2,
      district2,
      address2,
      notes: vendor.notes || '',
    });
    setModalOpen(true);
  };

  const closeModal = () => {
    if (modalRef.current?.open) {
      modalRef.current.close();
    }
    setModalOpen(false);
    setModalError(null);
    setEditingId(null);
  };

  const handleCity1Change = (nextCity: string) => {
    setForm((f) => ({
      ...f,
      city: nextCity,
      district: '',
      postalCode: '',
    }));
  };

  const handleDistrict1Change = (nextDistrict: string) => {
    setForm((f) => ({
      ...f,
      district: nextDistrict,
      postalCode: lookupPostalCode(f.city, nextDistrict),
    }));
  };

  const handleCity2Change = (nextCity: string) => {
    setForm((f) => ({
      ...f,
      city2: nextCity,
      district2: '',
      postalCode2: '',
    }));
  };

  const handleDistrict2Change = (nextDistrict: string) => {
    setForm((f) => ({
      ...f,
      district2: nextDistrict,
      postalCode2: lookupPostalCode(f.city2, nextDistrict),
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);

    if (!form.name.trim()) {
      setModalError('請輸入廠商名稱');
      return;
    }

    const isNew = !editingId;
    const newId = isNew ? `V${Date.now()}` : editingId;

    const payload: Vendor = {
      id: newId,
      name: form.name.trim(),
      taxId: form.taxId,
      nature: form.nature,
      owner: form.owner,
      contact: form.contact,
      fax: form.fax,
      phone1: form.phone1,
      phone2: form.phone2,
      postalCode: form.postalCode || lookupPostalCode(form.city, form.district),
      city: form.city,
      district: form.district,
      address1: form.address1.trim(),
      postalCode2:
        form.postalCode2 || lookupPostalCode(form.city2, form.district2),
      city2: form.city2,
      district2: form.district2,
      address2: form.address2.trim(),
      notes: form.notes,
    };

    closeModal();
    await saveVendor(payload);
    toast.success(isNew ? '新廠商資料已新增' : '廠商資料已儲存');
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    await deleteVendor(target.id);
    toast.success(`已刪除廠商「${target.name}」的資料`);
  };

  const inputClass =
    'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';

  return (
    <div className="space-y-5">
      {/* 頂部搜尋與新增控制列 */}
      <section className="occ-panel relative flex flex-col justify-between gap-4 overflow-hidden rounded-2xl p-4 lg:flex-row lg:items-center lg:px-6">
        <div
          className="absolute inset-x-0 top-0 h-1 bg-orange-500"
          aria-hidden="true"
        />
        <div className="flex items-center gap-2">
          <span className="occ-line-badge h-6 w-8 bg-orange-600 text-[10px] text-white dark:bg-orange-500 dark:text-slate-950">
            L7
          </span>
          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-orange-500/25 bg-orange-500/10 text-orange-600 dark:text-orange-400">
            <Building2 className="h-4 w-4" aria-hidden="true" />
          </span>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            廠商管理清單
          </h2>
          <span className="occ-readout font-mono-num rounded-lg px-2.5 py-0.5 text-xs font-bold text-slate-700 dark:text-orange-300">
            共 {filteredVendors.length} 家
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 sm:w-64 sm:flex-initial">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜尋廠商名稱、縣市、郵遞區號..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-sm text-slate-900 outline-none transition focus:border-orange-500 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-sm font-bold text-white shadow-xs transition hover:bg-orange-700 active:scale-[0.99] cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            新增廠商
          </button>
        </div>
      </section>

      {/* 廠商清單表格（最前方放置「修改」與「刪除」功能按鈕） */}
      <section className="occ-panel overflow-hidden rounded-2xl">
        <div
          tabIndex={0}
          role="region"
          aria-label="廠商管理清單表格"
          className="fleet-table-wrapper"
        >
          <table className="fleet-table fleet-table-responsive text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-100 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/90 dark:text-slate-300">
                <th className="w-36 px-4 py-3 whitespace-nowrap">操作</th>
                <th className="px-4 py-3 whitespace-nowrap">廠商名稱</th>
                <th className="px-4 py-3 whitespace-nowrap">統一編號</th>
                <th className="px-4 py-3 whitespace-nowrap">加工性質</th>
                <th className="px-4 py-3 whitespace-nowrap">負責人 / 聯絡人</th>
                <th className="px-4 py-3 whitespace-nowrap">電話 / 傳真</th>
                <th className="px-4 py-3 whitespace-nowrap">
                  郵遞區號 / 地址
                </th>
                <th className="px-4 py-3 whitespace-nowrap">備註</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredVendors.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    data-no-label="true"
                    className="py-12 text-center text-sm text-slate-500 dark:text-slate-400"
                  >
                    {vendors.length === 0
                      ? '尚無廠商資料，請點擊右上方「新增廠商」建檔'
                      : '找不到符合搜尋條件的廠商資料'}
                  </td>
                </tr>
              ) : (
                filteredVendors.map((v) => {
                  const region1 = `${v.city || ''}${v.district || ''}`;
                  const postal1 =
                    v.postalCode || lookupPostalCode(v.city, v.district);
                  const hasAddr1 = Boolean(postal1 || region1 || v.address1);

                  const region2 = `${v.city2 || ''}${v.district2 || ''}`;
                  const postal2 =
                    v.postalCode2 || lookupPostalCode(v.city2, v.district2);
                  const hasAddr2 = Boolean(postal2 || region2 || v.address2);

                  return (
                    <tr
                      key={v.id}
                      className="transition hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      {/* 清單前方：修改 & 刪除 */}
                      <td
                        data-label="操作"
                        className="px-4 py-3 whitespace-nowrap"
                      >
                        <div className="flex items-center justify-end gap-1.5 sm:justify-start">
                          <button
                            type="button"
                            onClick={() => openEditModal(v)}
                            className="inline-flex items-center gap-1 rounded-lg border border-orange-200 bg-orange-50 px-2.5 py-1.5 text-xs font-bold text-orange-700 transition hover:bg-orange-600 hover:text-white dark:border-orange-500/30 dark:bg-orange-500/15 dark:text-orange-300 dark:hover:bg-orange-600 dark:hover:text-white cursor-pointer"
                          >
                            <Edit3
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            修改
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(v)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 transition hover:bg-rose-600 hover:text-white dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-600 dark:hover:text-white cursor-pointer"
                          >
                            <Trash2
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            刪除
                          </button>
                        </div>
                      </td>

                      <td
                        data-label="廠商名稱"
                        className="px-4 py-3 font-bold whitespace-nowrap text-orange-700 dark:text-orange-400"
                      >
                        {v.name}
                      </td>

                      <td
                        data-label="統一編號"
                        className="font-mono-num px-4 py-3 whitespace-nowrap text-slate-700 dark:text-slate-200"
                      >
                        {v.taxId || '-'}
                      </td>

                      <td
                        data-label="加工性質"
                        className="px-4 py-3 whitespace-nowrap"
                      >
                        {v.nature ? (
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                            {v.nature}
                          </span>
                        ) : (
                          '-'
                        )}
                      </td>

                      <td
                        data-label="負責人 / 聯絡人"
                        className="px-4 py-3 text-xs whitespace-nowrap text-slate-700 dark:text-slate-300"
                      >
                        <div className="space-y-0.5">
                          {v.owner && <div>負責人：{v.owner}</div>}
                          {v.contact && <div>聯絡人：{v.contact}</div>}
                          {!v.owner && !v.contact && '-'}
                        </div>
                      </td>

                      <td
                        data-label="電話 / 傳真"
                        className="font-mono-num px-4 py-3 text-xs whitespace-nowrap text-slate-700 dark:text-slate-300"
                      >
                        <div className="space-y-0.5">
                          {v.phone1 && <div>{v.phone1}</div>}
                          {v.phone2 && <div>{v.phone2}</div>}
                          {v.fax && (
                            <div className="text-slate-400">傳真：{v.fax}</div>
                          )}
                          {!v.phone1 && !v.phone2 && !v.fax && '-'}
                        </div>
                      </td>

                      <td
                        data-label="郵遞區號 / 地址"
                        className="max-w-[280px] px-4 py-3 text-xs text-slate-600 dark:text-slate-300"
                      >
                        <div className="space-y-1">
                          {hasAddr1 && (
                            <div className="flex flex-wrap items-center justify-end gap-1 sm:justify-start">
                              {postal1 && (
                                <span className="font-mono-num rounded bg-orange-100 px-1.5 py-0.5 text-[11px] font-bold text-orange-800 dark:bg-orange-500/20 dark:text-orange-300">
                                  {postal1}
                                </span>
                              )}
                              {region1 && (
                                <span className="font-semibold text-slate-800 dark:text-slate-100">
                                  {region1}
                                </span>
                              )}
                              {v.address1 && <span>{v.address1}</span>}
                            </div>
                          )}
                          {hasAddr2 && (
                            <div className="flex flex-wrap items-center justify-end gap-1 text-slate-400 sm:justify-start">
                              {postal2 && (
                                <span className="font-mono-num rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                  {postal2}
                                </span>
                              )}
                              {region2 && <span>{region2}</span>}
                              {v.address2 && <span>{v.address2}</span>}
                            </div>
                          )}
                          {!hasAddr1 && !hasAddr2 && '-'}
                        </div>
                      </td>

                      <td
                        data-label="備註"
                        className="max-w-[180px] px-4 py-3 text-xs text-slate-500 dark:text-slate-400"
                      >
                        {v.notes || '-'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* 新增 / 修改廠商原生 Modal（支援中華郵政縣市／鄉鎮區／自動郵遞區號，可順暢捲動） */}
      <dialog
        ref={modalRef}
        aria-labelledby={modalTitleId}
        {...({ closedby: 'none' } as Record<string, string>)}
        className="no-print m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-2xl overflow-hidden rounded-2xl border border-orange-500/35 bg-white p-0 text-slate-900 shadow-2xl open:flex open:flex-col dark:border-orange-500/40 dark:bg-[#0b1426] dark:text-slate-100"
      >
        <div className="h-1 w-full shrink-0 bg-orange-500" aria-hidden="true" />
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 bg-slate-50/80 px-5 py-4 dark:border-slate-800 dark:bg-[#08101f]">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-100 text-orange-700 dark:bg-orange-500/20 dark:text-orange-300">
              {editingId ? (
                <Edit3 className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Building2 className="h-4 w-4" aria-hidden="true" />
              )}
            </span>
            <h1
              id={modalTitleId}
              className="text-base font-bold text-slate-900 sm:text-lg dark:text-white"
            >
              {editingId ? '修改廠商資料' : '新增廠商資料'}
            </h1>
          </div>

          <button
            type="button"
            onClick={closeModal}
            aria-label="關閉廠商編輯視窗"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 custom-scrollbar"
        >
          {modalError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-sm font-semibold text-rose-800 dark:border-rose-500/50 dark:bg-rose-950/60 dark:text-rose-200"
            >
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400"
                aria-hidden="true"
              />
              <span>{modalError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                廠商名稱 <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                autoFocus
                value={form.name}
                onChange={(e) => {
                  setModalError(null);
                  setForm((f) => ({ ...f, name: e.target.value }));
                }}
                className={`font-bold text-orange-700 dark:text-orange-400 ${inputClass}`}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                統一編號
              </label>
              <input
                type="text"
                value={form.taxId}
                onChange={(e) =>
                  setForm((f) => ({ ...f, taxId: e.target.value }))
                }
                className={`font-mono-num font-bold text-orange-700 dark:text-orange-400 ${inputClass}`}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                廠商加工性質
              </label>
              <input
                type="text"
                value={form.nature}
                onChange={(e) =>
                  setForm((f) => ({ ...f, nature: e.target.value }))
                }
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                負責人
              </label>
              <input
                type="text"
                value={form.owner}
                onChange={(e) =>
                  setForm((f) => ({ ...f, owner: e.target.value }))
                }
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                聯絡人
              </label>
              <input
                type="text"
                value={form.contact}
                onChange={(e) =>
                  setForm((f) => ({ ...f, contact: e.target.value }))
                }
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                傳真
              </label>
              <input
                type="text"
                value={form.fax}
                onChange={(e) => setForm((f) => ({ ...f, fax: e.target.value }))}
                className={`font-mono-num ${inputClass}`}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                電話 1
              </label>
              <input
                type="text"
                value={form.phone1}
                onChange={(e) =>
                  setForm((f) => ({ ...f, phone1: e.target.value }))
                }
                className={`font-mono-num ${inputClass}`}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                電話 2
              </label>
              <input
                type="text"
                value={form.phone2}
                onChange={(e) =>
                  setForm((f) => ({ ...f, phone2: e.target.value }))
                }
                className={`font-mono-num ${inputClass}`}
              />
            </div>

            {/* 主要地址（地址 1）：中華郵政 郵遞區號 + 縣市 + 鄉鎮(市)區 + 詳細地址 */}
            <div className="rounded-2xl border border-orange-200/80 bg-orange-50/40 p-3.5 sm:col-span-2 dark:border-orange-500/30 dark:bg-orange-950/20">
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-orange-800 dark:text-orange-300">
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  地址 1（主要配送地址 · 中華郵政郵遞區號自動對應）
                </span>
                {form.postalCode && (
                  <span className="font-mono-num rounded-md bg-orange-600 px-2 py-0.5 text-[11px] font-bold text-white">
                    郵遞區號 {form.postalCode}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                <div className="sm:col-span-3">
                  <label
                    htmlFor="vendor-postal-1"
                    className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400"
                  >
                    郵遞區號
                  </label>
                  <input
                    id="vendor-postal-1"
                    type="text"
                    readOnly
                    value={form.postalCode}
                    placeholder="自動對應"
                    className="font-mono-num w-full rounded-xl border border-slate-200 bg-slate-100 px-3 py-2.5 text-center text-sm font-bold text-orange-700 outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-orange-300"
                  />
                </div>

                <div className="sm:col-span-4">
                  <label
                    htmlFor="vendor-city-1"
                    className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400"
                  >
                    縣市
                  </label>
                  <select
                    id="vendor-city-1"
                    value={form.city}
                    onChange={(e) => handleCity1Change(e.target.value)}
                    className={inputClass}
                  >
                    <option value="">請選擇縣市</option>
                    {TAIWAN_CITIES.map((city) => (
                      <option key={city} value={city}>
                        {city}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-5">
                  <label
                    htmlFor="vendor-district-1"
                    className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400"
                  >
                    鄉鎮（市）區
                  </label>
                  <select
                    id="vendor-district-1"
                    value={form.district}
                    disabled={!form.city}
                    onChange={(e) => handleDistrict1Change(e.target.value)}
                    className={`${inputClass} disabled:cursor-not-allowed disabled:opacity-55`}
                  >
                    <option value="">
                      {form.city ? '請選擇鄉鎮(市)區' : '請先選取縣市'}
                    </option>
                    {districts1.map((d) => (
                      <option key={`${form.city}-${d.name}`} value={d.name}>
                        {d.name} ({d.postalCode})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-12">
                  <label
                    htmlFor="vendor-address-1"
                    className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400"
                  >
                    詳細地址（路／街／段／巷／弄／號／樓）
                  </label>
                  <input
                    id="vendor-address-1"
                    type="text"
                    value={form.address1}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, address1: e.target.value }))
                    }
                    placeholder="例如：松仁路 100 號 5 樓"
                    className={inputClass}
                  />
                </div>
              </div>
            </div>

            {/* 備用地址（地址 2）：選填 */}
            <div className="rounded-2xl border border-slate-200/90 bg-slate-50/50 p-3.5 sm:col-span-2 dark:border-slate-800 dark:bg-slate-950/40">
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                  <MapPin className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  地址 2（備用／廠區地址，選填）
                </span>
                {form.postalCode2 && (
                  <span className="font-mono-num rounded-md bg-slate-700 px-2 py-0.5 text-[11px] font-bold text-white dark:bg-slate-600">
                    郵遞區號 {form.postalCode2}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                <div className="sm:col-span-3">
                  <label
                    htmlFor="vendor-postal-2"
                    className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400"
                  >
                    郵遞區號
                  </label>
                  <input
                    id="vendor-postal-2"
                    type="text"
                    readOnly
                    value={form.postalCode2}
                    placeholder="自動對應"
                    className="font-mono-num w-full rounded-xl border border-slate-200 bg-slate-100 px-3 py-2.5 text-center text-sm font-bold text-slate-700 outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200"
                  />
                </div>

                <div className="sm:col-span-4">
                  <label
                    htmlFor="vendor-city-2"
                    className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400"
                  >
                    縣市
                  </label>
                  <select
                    id="vendor-city-2"
                    value={form.city2}
                    onChange={(e) => handleCity2Change(e.target.value)}
                    className={inputClass}
                  >
                    <option value="">請選擇縣市</option>
                    {TAIWAN_CITIES.map((city) => (
                      <option key={city} value={city}>
                        {city}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-5">
                  <label
                    htmlFor="vendor-district-2"
                    className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400"
                  >
                    鄉鎮（市）區
                  </label>
                  <select
                    id="vendor-district-2"
                    value={form.district2}
                    disabled={!form.city2}
                    onChange={(e) => handleDistrict2Change(e.target.value)}
                    className={`${inputClass} disabled:cursor-not-allowed disabled:opacity-55`}
                  >
                    <option value="">
                      {form.city2 ? '請選擇鄉鎮(市)區' : '請先選取縣市'}
                    </option>
                    {districts2.map((d) => (
                      <option key={`${form.city2}-${d.name}`} value={d.name}>
                        {d.name} ({d.postalCode})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-12">
                  <label
                    htmlFor="vendor-address-2"
                    className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400"
                  >
                    詳細地址 2
                  </label>
                  <input
                    id="vendor-address-2"
                    type="text"
                    value={form.address2}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, address2: e.target.value }))
                    }
                    placeholder="輸入備用或廠區詳細地址（選填）"
                    className={inputClass}
                  />
                </div>
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                備註
              </label>
              <textarea
                rows={2}
                value={form.notes}
                onChange={(e) =>
                  setForm((f) => ({ ...f, notes: e.target.value }))
                }
                className={inputClass}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={closeModal}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-5 py-2 text-sm font-bold text-white shadow-xs transition hover:bg-orange-700 cursor-pointer"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              儲存廠商
            </button>
          </div>
        </form>
      </dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="確認刪除廠商資料"
        description={`您確定要刪除「${deleteTarget?.name || ''}」的廠商資料嗎？刪除後將無法復原。`}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
