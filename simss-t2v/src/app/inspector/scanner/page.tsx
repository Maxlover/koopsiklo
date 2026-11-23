'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

interface InspectorProfile {
  userId: string;
  memberCode: string;
  fullName: string;
  email: string | null;
  phoneNumber: string | null;
  picture: string | null;
  roleName: string;
}

interface WasteCategory {
  categoryId: number | string;
  categoryName: string;
  pointMultiplierPerKg: number;
}

interface PreListingItemDetail {
  itemId?: string;
  preListingItemId: string;
  categoryId: string;
  categoryName: string;
  pointMultiplierPerKg: number;
  estimatedWeightKg: number;
  estimatedPoints: number;
}

interface PreListingItem {
  preListingId: string;
  preListingCode: string;
  memberName: string;
  memberCode: string;
  estimatedTotalWeightKg: number;
  estimatedPointsYield: number;
  status: string;
  declaredAt: string;
  items: PreListingItemDetail[];
}

export default function InspectorScannerPage() {
  const router = useRouter();
  const [inspector, setInspector] = useState<InspectorProfile | null>(null);
  const [preListings, setPreListings] = useState<PreListingItem[]>([]);
  const [availableCategories, setAvailableCategories] = useState<WasteCategory[]>([]);
  const [loading, setLoading] = useState(true);
  
  // Scan / Search input & Camera state
  const [scanCodeInput, setScanCodeInput] = useState('');
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [selectedListing, setSelectedListing] = useState<PreListingItem | null>(null);

  // Scale weight mapping & extra inspected items added on-the-fly
  const [itemWeights, setItemWeights] = useState<{ [itemId: string]: number }>({});
  const [extraItems, setExtraItems] = useState<Array<{ categoryId: string | number; categoryName: string; pointMultiplierPerKg: number; actualWeightKg: number }>>([]);
  
  // Modal / selector state for adding new items
  const [showAddModal, setShowAddModal] = useState(false);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | number>('');
  const [extraWeightInput, setExtraWeightInput] = useState<string>('');

  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [inspectorRes, listingsRes, categoriesRes] = await Promise.all([
        fetch('/api/inspector/profile', { cache: 'no-store' }),
        fetch('/api/inspector/pending-listings', { cache: 'no-store' }),
        fetch('/api/inspector/categories', { cache: 'no-store' })
      ]);
      
      const inspectorJson = await inspectorRes.json();
      if (inspectorJson.success && inspectorJson.inspector) {
        if (inspectorJson.inspector.roleName !== 'MRFInspector' && inspectorJson.inspector.roleName !== 'Admin') {
          setMessage({ type: 'error', text: 'Unauthorized: This terminal is restricted to MRF Inspectors only.' });
          setTimeout(() => router.push('/'), 2000);
          return;
        }
        setInspector(inspectorJson.inspector);
      } else {
        setMessage({ type: 'error', text: 'Failed to authenticate inspector profile.' });
        setTimeout(() => router.push('/auth/login'), 2000);
        return;
      }

      const listingsJson = await listingsRes.json();
      if (listingsJson.success) {
        setPreListings(listingsJson.preListings || []);
      }

      const categoriesJson = await categoriesRes.json();
      if (categoriesJson.success && categoriesJson.categories) {
        setAvailableCategories(categoriesJson.categories);
      }
    } catch (err) {
      console.error('Failed to load inspector data:', err);
      setMessage({ type: 'error', text: 'Network error while loading inspector data.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const toggleCamera = async () => {
    if (!isCameraActive) {
      setIsCameraActive(true);
      setMessage(null);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } catch (err) {
        console.error('Camera access error:', err);
        setMessage({ type: 'error', text: 'Unable to access camera. Please check permissions.' });
        setIsCameraActive(false);
      }
    } else {
      if (videoRef.current && videoRef.current.srcObject) {
        const stream = videoRef.current.srcObject as MediaStream;
        stream.getTracks().forEach((track) => track.stop());
        videoRef.current.srcObject = null;
      }
      setIsCameraActive(false);
    }
  };

  const handleScanPreListing = (codeToScan?: string) => {
    const targetCode = codeToScan || scanCodeInput.trim();
    if (!targetCode) {
      setMessage({ type: 'error', text: 'Please enter or scan a valid Pre-Listing Code.' });
      return;
    }

    const found = preListings.find(
      (item) => item.preListingCode.toUpperCase() === targetCode.toUpperCase()
    );

    if (!found) {
      setMessage({ type: 'error', text: `Pre-Listing code "${targetCode}" not found in queue.` });
      setSelectedListing(null);
      return;
    }

    setSelectedListing(found);
    setExtraItems([]);
    setMessage({ type: 'success', text: `Successfully scanned pre-listing: ${found.preListingCode}` });
    setScanCodeInput('');
    setIsCameraActive(false);

    const initialWeights: { [itemId: string]: number } = {};
    found.items.forEach((subItem) => {
      const key = subItem.itemId || subItem.preListingItemId;
      initialWeights[key] = Number(subItem.estimatedWeightKg ?? 0);
    });
    setItemWeights(initialWeights);
  };

  const handleWeightChange = (itemId: string, val: string) => {
    const parsed = val === '' ? 0 : parseFloat(val);
    setItemWeights((prev) => ({ ...prev, [itemId]: Number.isNaN(parsed) ? 0 : parsed }));
  };

  const handleExtraWeightChange = (index: number, val: string) => {
    const parsed = val === '' ? 0 : parseFloat(val);
    setExtraItems((prev) => {
      const updated = [...prev];
      updated[index].actualWeightKg = Number.isNaN(parsed) ? 0 : parsed;
      return updated;
    });
  };

  const handleAddExtraItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCategoryId) return;

    const categoryObj = availableCategories.find(c => String(c.categoryId) === String(selectedCategoryId));
    if (!categoryObj) return;

    const weight = parseFloat(extraWeightInput) || 0;

    setExtraItems((prev) => [
      ...prev,
      {
        categoryId: categoryObj.categoryId,
        categoryName: categoryObj.categoryName,
        pointMultiplierPerKg: Number(categoryObj.pointMultiplierPerKg ?? 1.0),
        actualWeightKg: Number.isNaN(weight) ? 0 : weight,
      }
    ]);

    setSelectedCategoryId('');
    setExtraWeightInput('');
    setShowAddModal(false);
  };

  const handleRemoveExtraItem = (index: number) => {
    setExtraItems((prev) => prev.filter((_, i) => i !== index));
  };

  const totalPreListingWeight = selectedListing
    ? selectedListing.items.reduce((sum, sub) => {
        const key = sub.itemId || sub.preListingItemId;
        return sum + Number(itemWeights[key] || 0);
      }, 0)
    : 0;

  const totalExtraWeight = extraItems.reduce((sum, ext) => sum + Number(ext.actualWeightKg || 0), 0);
  const totalActualWeight = totalPreListingWeight + totalExtraWeight;

  const totalPreListingPoints = selectedListing
    ? selectedListing.items.reduce(
        (sum, sub) => {
          const key = sub.itemId || sub.preListingItemId;
          return sum + Number(itemWeights[key] || 0) * Number(sub.pointMultiplierPerKg ?? 1);
        },
        0
      )
    : 0;

  const totalExtraPoints = extraItems.reduce(
    (sum, ext) => sum + Number(ext.actualWeightKg || 0) * Number(ext.pointMultiplierPerKg ?? 1),
    0
  );
  const totalPointsEarned = totalPreListingPoints + totalExtraPoints;

  const handleApproveBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedListing) return;

    setSubmitting(true);
    setMessage(null);

    try {
      const itemsToSubmit = [
        ...selectedListing.items.map((sub) => {
          const key = sub.itemId || sub.preListingItemId;
          return {
            preListingItemId: sub.preListingItemId,
            itemId: sub.itemId,
            categoryId: sub.categoryId,
            actualWeightKg: Number(itemWeights[key] || 0),
          };
        }),
        ...extraItems.map((ext) => ({
          isExtraItem: true,
          categoryId: ext.categoryId,
          actualWeightKg: Number(ext.actualWeightKg || 0),
        }))
      ];

      const res = await fetch('/api/inspector/submit-inspection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          preListingId: selectedListing.preListingId,
          items: itemsToSubmit,
        }),
      });

      const json = await res.json();
      if (json.success) {
        setMessage({
          type: 'success',
          text: json.message || `Waste inspection logged successfully! Awaiting Admin approval for token release.`,
        });
        setSelectedListing(null);
        setExtraItems([]);
        fetchData();
      } else {
        setMessage({ type: 'error', text: json.message || 'Failed to process waste submission batch.' });
      }
    } catch {
      setMessage({ type: 'error', text: 'Network error while processing inspection batch.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#0d1527] text-slate-100 p-6 sm:p-10 font-sans">
      <div className="mx-auto max-w-6xl space-y-8">
        
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 bg-[#131e36] p-6 rounded-3xl border border-slate-800 shadow-xl">
          <div className="flex items-center gap-4">
            {inspector?.picture ? (
              <img src={inspector.picture} alt={inspector.fullName} className="w-14 h-14 rounded-2xl object-cover border-2 border-amber-500 shadow-md" />
            ) : (
              <div className="w-14 h-14 rounded-2xl bg-amber-950/80 border-2 border-amber-500 text-amber-400 flex items-center justify-center font-black text-lg">
                {inspector?.fullName ? inspector.fullName.charAt(0) : '⚖️'}
              </div>
            )}
            <div>
              <span className="text-[10px] uppercase font-bold text-amber-400 tracking-widest block">MRF Operations Terminal (Gate A)</span>
              <h1 className="text-xl sm:text-2xl font-black text-white mt-0.5">Automated Waste Inspection & Inventory Routing</h1>
              <p className="text-xs text-slate-400 mt-0.5">
                Inspector: <strong className="text-slate-200">{inspector ? inspector.fullName : 'Loading...'}</strong> ({inspector?.memberCode || 'MRF Inspector'})
              </p>
            </div>
          </div>
          <Link href="/" className="rounded-xl bg-slate-800 hover:bg-slate-700 px-4 py-2.5 text-xs font-bold text-slate-200 border border-slate-700 transition">
            🏠 Home
          </Link>
        </div>

        {message && (
          <div className={`p-4 rounded-2xl border text-xs font-bold ${
            message.type === 'success' ? 'bg-[#004d33] border-[#00e699]/40 text-[#00e699]' : 'bg-rose-950/80 border-rose-600/50 text-rose-300'
          }`}>
            {message.text}
          </div>
        )}

        {/* Scanner Bar */}
        <div className="bg-[#131e36] p-6 rounded-3xl border border-slate-800 shadow-xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider">
              Scan QR Code or Enter Pre-Listing Code
            </label>
            <button
              type="button"
              onClick={toggleCamera}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition border ${
                isCameraActive ? 'bg-rose-950 border-rose-600 text-rose-300' : 'bg-[#0d1527] border-slate-700 text-[#00e699]'
              }`}
            >
              {isCameraActive ? '✕ Close Camera Scanner' : '📷 Activate Camera Scanner'}
            </button>
          </div>

          {isCameraActive && (
            <div className="relative rounded-2xl overflow-hidden bg-black border border-slate-700 max-w-md mx-auto aspect-video flex items-center justify-center">
              <video ref={videoRef} autoPlay playsInline className="w-full h-full object-cover" />
            </div>
          )}

          <div className="flex flex-wrap sm:flex-nowrap gap-3">
            <input
              type="text"
              placeholder="e.g., TXN-PL-20261103-3055"
              value={scanCodeInput}
              onChange={(e) => setScanCodeInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleScanPreListing(); }}
              className="flex-1 rounded-xl bg-[#0d1527] border border-slate-700 px-4 py-3 text-sm text-white font-mono focus:outline-none focus:border-[#00e699]"
            />
            <button
              type="button"
              onClick={() => handleScanPreListing()}
              className="rounded-xl bg-[#00e699] hover:bg-[#00c885] px-6 py-3 text-xs font-black text-[#0d1527] shadow transition"
            >
              Verify Code
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Queue */}
          <div className="lg:col-span-2 rounded-3xl bg-[#131e36] p-6 border border-slate-800 shadow-xl space-y-4">
            <h2 className="text-base font-bold text-white">Pending Pre-Listings Queue ({preListings.length})</h2>
            {loading ? (
              <div className="py-12 text-center text-slate-500 text-xs">Loading queue...</div>
            ) : preListings.length === 0 ? (
              <div className="py-12 text-center text-slate-500 text-xs italic">No pending pre-listings found in queue.</div>
            ) : (
              <div className="space-y-3">
                {preListings.map((item) => (
                  <div 
                    key={item.preListingId}
                    onClick={() => handleScanPreListing(item.preListingCode)}
                    className={`p-4 rounded-2xl border transition cursor-pointer flex items-center justify-between ${
                      selectedListing?.preListingId === item.preListingId ? 'bg-[#182645] border-[#00e699]' : 'bg-[#0d1527] border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-amber-400 text-xs">{item.preListingCode}</span>
                        <span className="text-xs text-slate-400">• {item.memberName} ({item.memberCode})</span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1">Declared: {new Date(item.declaredAt).toLocaleString()}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-mono font-black text-white text-sm">{Number(item.estimatedTotalWeightKg ?? 0).toFixed(2)} kg</p>
                      <p className="font-mono text-[11px] text-[#00e699]">~{Number(item.estimatedPointsYield ?? 0).toFixed(2)} pts</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Scale Station */}
          <div className="rounded-3xl bg-[#131e36] p-6 border border-slate-800 shadow-xl space-y-6">
            <div>
              <span className="text-[10px] uppercase font-bold text-[#00e699] tracking-widest block">SCALE STATION (GATE A)</span>
              <h3 className="text-lg font-bold text-white">Record Actual Weights</h3>
            </div>

            {selectedListing ? (
              <form onSubmit={handleApproveBatch} className="space-y-5">
                <div className="p-3.5 rounded-xl bg-[#0d1527] border border-slate-800 text-xs space-y-1 font-mono">
                  <p className="text-slate-400">Code: <span className="text-amber-400 font-bold">{selectedListing.preListingCode}</span></p>
                  <p className="text-slate-400">Member: <span className="text-white font-bold">{selectedListing.memberName}</span></p>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Itemized Scale Verification</span>
                    <button
                      type="button"
                      onClick={() => setShowAddModal(true)}
                      className="text-[11px] font-bold text-[#00e699] hover:underline"
                    >
                      + Add Item
                    </button>
                  </div>
                  
                  <div className="space-y-3">
                    {selectedListing.items.map((subItem, idx) => {
                      const itemKey = subItem.itemId || subItem.preListingItemId || `item-${idx}`;
                      const currentWeight = itemWeights[itemKey] ?? 0;
                      const multiplier = Number(subItem.pointMultiplierPerKg ?? 1);
                      const calculatedPoints = currentWeight * multiplier;

                      return (
                        <div key={itemKey} className="bg-[#0d1527] border border-slate-800 rounded-2xl p-3.5 space-y-2.5">
                          <div className="flex items-center justify-between text-xs font-mono">
                            <span className="font-bold text-white">{subItem.categoryName} <span className="text-[10px] text-amber-300 font-normal">(Pre-listed)</span></span>
                            <span className="text-slate-400 text-[11px]">{multiplier} pts/kg</span>
                          </div>
                          <div className="flex items-center gap-3">
                            <div className="flex-1">
                              <label className="block text-[10px] text-slate-500 font-mono mb-1">Scale Weight (kg)</label>
                              <input
                                type="number"
                                step="0.01"
                                value={currentWeight}
                                onChange={(e) => handleWeightChange(itemKey, e.target.value)}
                                className="w-full rounded-xl bg-[#131e36] border border-slate-700 px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-[#00e699]"
                                required
                              />
                            </div>
                            <div className="text-right font-mono min-w-[70px]">
                              <label className="block text-[10px] text-slate-500 mb-1">Yield</label>
                              <span className="text-xs font-bold text-[#00e699]">~{calculatedPoints.toFixed(2)} pts</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}

                    {extraItems.map((ext, idx) => {
                      const weight = ext.actualWeightKg ?? 0;
                      const multiplier = Number(ext.pointMultiplierPerKg ?? 1);
                      const calculatedExtraPoints = weight * multiplier;

                      return (
                        <div key={`extra-${idx}`} className="bg-[#0d1527] border border-amber-500/50 rounded-2xl p-3.5 space-y-2.5">
                          <div className="flex items-center justify-between text-xs font-mono">
                            <span className="font-bold text-amber-300">{ext.categoryName} <span className="text-[10px] bg-amber-500/20 px-1.5 py-0.5 rounded text-amber-400">Extra Item</span></span>
                            <button type="button" onClick={() => handleRemoveExtraItem(idx)} className="text-rose-400 hover:text-rose-300 text-[10px] font-bold">Remove</button>
                          </div>
                          <div className="flex items-center gap-3">
                            <div className="flex-1">
                              <label className="block text-[10px] text-slate-500 font-mono mb-1">Scale Weight (kg)</label>
                              <input
                                type="number"
                                step="0.01"
                                value={weight}
                                onChange={(e) => handleExtraWeightChange(idx, e.target.value)}
                                className="w-full rounded-xl bg-[#131e36] border border-slate-700 px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-amber-400"
                                required
                              />
                            </div>
                            <div className="text-right font-mono min-w-[70px]">
                              <label className="block text-[10px] text-slate-500 mb-1">Yield</label>
                              <span className="text-xs font-bold text-[#00e699]">~{calculatedExtraPoints.toFixed(2)} pts</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-[#0d1527] border border-slate-800 flex items-center justify-between text-xs font-mono">
                  <div>
                    <p className="text-[10px] text-slate-500 uppercase">Total Verified Weight</p>
                    <p className="font-bold text-white text-sm">{totalActualWeight.toFixed(2)} kg</p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] text-slate-500 uppercase">Estimated Points Yield</p>
                    <p className="font-bold text-[#00e699] text-sm">~{totalPointsEarned.toFixed(2)} pts</p>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-xl bg-[#00e699] hover:bg-[#00c885] py-3 text-xs font-black text-[#0d1527] shadow transition"
                >
                  {submitting ? 'Submitting Batch...' : 'Submit to MRF Batch (Awaiting Admin Approval)'}
                </button>
              </form>
            ) : (
              <div className="py-20 text-center text-slate-500 text-xs italic">
                Activate camera scanner or select an item from the queue to load scale verification.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Add Item Modal */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
          <div className="bg-[#131e36] border border-slate-700 rounded-3xl p-6 max-w-md w-full space-y-4 shadow-2xl">
            <h3 className="text-base font-bold text-white">Add Unlisted Waste Item</h3>
            <p className="text-xs text-slate-400">Select a category and weigh the additional recyclables on the scale.</p>

            <form onSubmit={handleAddExtraItem} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">Waste Category</label>
                <select
                  value={selectedCategoryId}
                  onChange={(e) => setSelectedCategoryId(e.target.value)}
                  className="w-full rounded-xl bg-[#0d1527] border border-slate-700 px-3 py-2.5 text-xs text-white focus:outline-none focus:border-[#00e699]"
                  required
                >
                  <option value="">Select Category...</option>
                  {availableCategories.map((cat) => (
                    <option key={String(cat.categoryId)} value={String(cat.categoryId)}>
                      {cat.categoryName} ({cat.pointMultiplierPerKg ?? 1} pts/kg)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">Scale Weight (kg)</label>
                <input
                  type="number"
                  step="0.01"
                  placeholder="0.00"
                  value={extraWeightInput}
                  onChange={(e) => setExtraWeightInput(e.target.value)}
                  className="w-full rounded-xl bg-[#0d1527] border border-slate-700 px-3 py-2.5 text-xs text-white font-mono focus:outline-none focus:border-[#00e699]"
                  required
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="flex-1 rounded-xl bg-slate-800 hover:bg-slate-700 py-2.5 text-xs font-bold text-slate-300 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 rounded-xl bg-[#00e699] hover:bg-[#00c885] py-2.5 text-xs font-black text-[#0d1527] transition"
                >
                  Add to Batch
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}