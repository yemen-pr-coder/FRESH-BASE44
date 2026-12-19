import { useEffect, useRef, useState } from "react";
import { Upload, Crop, Check, Loader2, Trash2, ImagePlus, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { resolveMediaUrl } from "@/lib/mediaUrl";

const IMAGE_SLOTS = [
  { key: "main", label: "الصورة الرئيسية" },
  { key: "kg", label: "كيلو" },
  { key: "half_kg", label: "نصف كجم" },
  { key: "box", label: "كرتون" },
];

const ASPECT_OPTIONS = [
  { id: "1:1", label: "1:1 مربع", ratio: 1 },
  { id: "4:3", label: "4:3 أفقي", ratio: 4 / 3 },
  { id: "free", label: "أصلي", ratio: null },
];

const OUTPUT_MAX_PX = 900;

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function encodeCanvasBlob(canvas, preferredMime, quality) {
  return new Promise((resolve) => {
    canvas.toBlob(
      (blob) => {
        if (blob && blob.type === preferredMime) {
          resolve({ blob, mime: preferredMime });
          return;
        }
        // Fallback to WebP if browser canvas encoder does not emit AVIF
        canvas.toBlob(
          (webpBlob) => {
            resolve({
              blob: webpBlob || blob,
              mime: webpBlob?.type || blob?.type || "image/webp",
            });
          },
          "image/webp",
          quality,
        );
      },
      preferredMime,
      quality,
    );
  });
}

export function ProductImageUploader({
  mainImage,
  variantImages = {},
  onMainChange,
  onVariantChange,
}) {
  const [activeSlot, setActiveSlot] = useState("main");
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [sourceImage, setSourceImage] = useState(null); // { img, objectUrl, name, originalBytes }
  const [aspectId, setAspectId] = useState("1:1");
  const [format, setFormat] = useState("image/webp");
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [compressionStat, setCompressionStat] = useState(null);
  const [previewUrls, setPreviewUrls] = useState({});

  const fileInputRef = useRef(null);
  const previewCanvasRef = useRef(null);
  const dragOriginRef = useRef(null);

  const currentUrl = activeSlot === "main" ? mainImage : variantImages?.[activeSlot] || "";
  const previewSrc = previewUrls[currentUrl] || resolveMediaUrl(currentUrl);

  // Clean up object URL when source changes or unmounts
  useEffect(() => {
    return () => {
      if (sourceImage?.objectUrl) URL.revokeObjectURL(sourceImage.objectUrl);
    };
  }, [sourceImage]);

  const loadFile = (file) => {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp|avif)$/i.test(file.type)) {
      toast.error("الصيغ المدعومة: JPEG أو PNG أو WebP أو AVIF");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error("الحد الأقصى للملف قبل الضغط هو 10 ميجابايت");
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      setSourceImage({
        img,
        objectUrl,
        name: file.name,
        originalBytes: file.size,
      });
      setZoom(1);
      setPan({ x: 0, y: 0 });
      setCompressionStat(null);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      toast.error("تعذر قراءة الصورة المختارة");
    };
    img.src = objectUrl;
  };

  // Compute crop geometry inside natural image pixels
  const computeCropRect = (img) => {
    const aspect = ASPECT_OPTIONS.find((a) => a.id === aspectId)?.ratio ?? img.naturalWidth / img.naturalHeight;
    let baseW = img.naturalWidth;
    let baseH = baseW / aspect;
    if (baseH > img.naturalHeight) {
      baseH = img.naturalHeight;
      baseW = baseH * aspect;
    }
    const cropW = baseW / zoom;
    const cropH = baseH / zoom;
    const maxOffsetX = Math.max(0, (img.naturalWidth - cropW) / 2);
    const maxOffsetY = Math.max(0, (img.naturalHeight - cropH) / 2);

    const cx = img.naturalWidth / 2 - pan.x * maxOffsetX;
    const cy = img.naturalHeight / 2 - pan.y * maxOffsetY;
    const sx = Math.max(0, Math.min(img.naturalWidth - cropW, cx - cropW / 2));
    const sy = Math.max(0, Math.min(img.naturalHeight - cropH, cy - cropH / 2));
    return { sx, sy, sw: cropW, sh: cropH, aspect };
  };

  // Redraw interactive crop preview
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !sourceImage?.img) return;
    const img = sourceImage.img;
    const { sx, sy, sw, sh, aspect } = computeCropRect(img);

    const previewW = 320;
    const previewH = Math.round(previewW / aspect);
    canvas.width = previewW;
    canvas.height = previewH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, previewW, previewH);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, previewW, previewH);

    // Rule-of-thirds crop guide
    ctx.strokeStyle = "rgba(255,255,255,0.45)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(previewW / 3, 0);
    ctx.lineTo(previewW / 3, previewH);
    ctx.moveTo((previewW * 2) / 3, 0);
    ctx.lineTo((previewW * 2) / 3, previewH);
    ctx.moveTo(0, previewH / 3);
    ctx.lineTo(previewW, previewH / 3);
    ctx.moveTo(0, (previewH * 2) / 3);
    ctx.lineTo(previewW, (previewH * 2) / 3);
    ctx.stroke();
  }, [sourceImage, aspectId, zoom, pan]);

  const onPointerDown = (e) => {
    dragOriginRef.current = { x: e.clientX, y: e.clientY, startPan: { ...pan } };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const onPointerMove = (e) => {
    if (!dragOriginRef.current) return;
    const dx = (e.clientX - dragOriginRef.current.x) / 140;
    const dy = (e.clientY - dragOriginRef.current.y) / 140;
    setPan({
      x: Math.max(-1, Math.min(1, dragOriginRef.current.startPan.x + dx)),
      y: Math.max(-1, Math.min(1, dragOriginRef.current.startPan.y + dy)),
    });
  };

  const onPointerUp = () => {
    dragOriginRef.current = null;
  };

  const assignSlotUrl = (url) => {
    if (activeSlot === "main") {
      onMainChange(url);
    } else {
      onVariantChange(activeSlot, url);
    }
  };

  const handleCompressAndUpload = async () => {
    if (!sourceImage?.img) return;
    setUploading(true);
    try {
      const img = sourceImage.img;
      const { sx, sy, sw, sh, aspect } = computeCropRect(img);
      const outW = aspect >= 1 ? Math.min(OUTPUT_MAX_PX, Math.round(sw)) : Math.round(Math.min(OUTPUT_MAX_PX, Math.round(sh)) * aspect);
      const outH = Math.max(1, Math.round(outW / aspect));

      const outCanvas = document.createElement("canvas");
      outCanvas.width = Math.max(1, outW);
      outCanvas.height = Math.max(1, outH);
      const ctx = outCanvas.getContext("2d");
      if (!ctx) throw new Error("تعذر تهيئة أداة القص");
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outCanvas.width, outCanvas.height);

      const { blob, mime } = await encodeCanvasBlob(outCanvas, format, 0.82);
      if (!blob) throw new Error("تعذر ضغط الصورة");

      const ext = mime === "image/avif" ? "avif" : "webp";
      const formData = new FormData();
      formData.append("file", blob, `product-${activeSlot}.${ext}`);
      formData.append("slot", activeSlot);

      const res = await fetch("/api/admin/upload-image", {
        method: "POST",
        body: formData,
        credentials: "include",
        headers: { "X-Requested-With": "XMLHttpRequest" },
      });

      const payload = await res.json().catch(() => ({}));
      const storedPath = payload?.path || payload?.url;
      const previewUrl = payload?.publicUrl || payload?.url || resolveMediaUrl(storedPath);
      if (!res.ok || !storedPath) {
        throw new Error(payload?.error || "فشل رفع الصورة");
      }

      if (previewUrl) {
        setPreviewUrls((prev) => ({ ...prev, [storedPath]: previewUrl }));
      }
      assignSlotUrl(storedPath);
      const savedPct =
        sourceImage.originalBytes > 0
          ? Math.max(0, Math.round((1 - blob.size / sourceImage.originalBytes) * 100))
          : 0;
      setCompressionStat({
        before: formatBytes(sourceImage.originalBytes),
        after: formatBytes(blob.size),
        savedPct,
        format: ext.toUpperCase(),
      });
      setSourceImage(null);
      toast.success(`تم قص وضغط الصورة (${ext.toUpperCase()}) ورفعها بنجاح`);
    } catch (err) {
      toast.error(err?.message || "تعذر رفع الصورة");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-bold">صور المنتج والمتغيرات (WebP / AVIF)</p>
          <p className="text-xs text-muted-foreground">
            اسحب الصورة وأفلتها ليتم اقتصاصها وضغطها تلقائياً وربطها بالمتغير المحدد.
          </p>
        </div>
      </div>

      {/* Variant tabs */}
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="صور المتغيرات">
        {IMAGE_SLOTS.map((slot) => {
          const filled =
            slot.key === "main" ? Boolean(mainImage) : Boolean(variantImages?.[slot.key]);
          const active = activeSlot === slot.key;
          return (
            <button
              key={slot.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setActiveSlot(slot.key);
                setSourceImage(null);
              }}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition min-h-[38px]",
                active
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background hover:bg-muted",
              )}
            >
              <span>{slot.label}</span>
              {filled && <Check size={13} aria-hidden="true" />}
            </button>
          );
        })}
      </div>

      {/* Crop & compress interactive studio */}
      {sourceImage ? (
        <div className="space-y-3 rounded-xl border border-primary/30 bg-muted/30 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-primary">
              <Crop size={14} /> اقتصاص ومعاينة ({formatBytes(sourceImage.originalBytes)})
            </span>
            <div className="flex flex-wrap gap-1">
              {ASPECT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setAspectId(opt.id);
                    setPan({ x: 0, y: 0 });
                  }}
                  className={cn(
                    "rounded-lg px-2 py-1 text-2xs font-semibold border",
                    aspectId === opt.id
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex justify-center overflow-hidden rounded-xl bg-black/80 p-2">
            <canvas
              ref={previewCanvasRef}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              className="max-w-full cursor-grab rounded-lg active:cursor-grabbing touch-none"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <Label>التكبير: {zoom.toFixed(1)}× (اسحب الصورة للتحريك)</Label>
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1);
                    setPan({ x: 0, y: 0 });
                  }}
                  className="inline-flex items-center gap-1 text-2xs text-muted-foreground hover:text-foreground"
                >
                  <RotateCcw size={12} /> إعادة ضبط
                </button>
              </div>
              <input
                type="range"
                min="1"
                max="3"
                step="0.05"
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                className="w-full accent-primary"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs">صيغة الضغط التلقائي</Label>
              <div className="flex gap-2">
                {[
                  { id: "image/webp", label: "WebP (موصى به)" },
                  { id: "image/avif", label: "AVIF (فائق الضغط)" },
                ].map((fmt) => (
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() => setFormat(fmt.id)}
                    className={cn(
                      "flex-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold",
                      format === fmt.id
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border bg-card",
                    )}
                  >
                    {fmt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              onClick={handleCompressAndUpload}
              disabled={uploading}
              className="min-h-[40px]"
            >
              {uploading ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
              قص وضغط ورفع
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setSourceImage(null)}
              disabled={uploading}
              className="min-h-[40px]"
            >
              إلغاء
            </Button>
          </div>
        </div>
      ) : (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const file = e.dataTransfer?.files?.[0];
            if (file) loadFile(file);
          }}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={cn(
            "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-5 text-center transition",
            dragging
              ? "border-primary bg-primary/5"
              : "border-border bg-muted/20 hover:border-primary/50 hover:bg-muted/40",
          )}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) loadFile(file);
              e.target.value = "";
            }}
          />
          <ImagePlus size={26} className="text-primary" aria-hidden="true" />
          <p className="text-xs font-bold">
            اسحب وأفلت صورة لـ «{IMAGE_SLOTS.find((s) => s.key === activeSlot)?.label}» أو انقر للاختيار
          </p>
          <p className="text-2xs text-muted-foreground">
            تحويل تلقائي إلى WebP / AVIF مع اقتصاص تفاعلي قبل الرفع
          </p>
        </div>
      )}

      {compressionStat && (
        <p className="rounded-lg bg-success-soft px-3 py-1.5 text-2xs font-semibold text-success">
          تم الضغط ({compressionStat.format}): {compressionStat.before} ← {compressionStat.after} (توفير {compressionStat.savedPct}٪)
        </p>
      )}

      {/* Preview & direct path/URL fallback */}
      <div className="flex items-center gap-3">
        {previewSrc ? (
          <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-border bg-muted">
            <img src={previewSrc} alt="معاينة الصورة" className="h-full w-full object-cover" />
          </div>
        ) : null}
        <div className="flex-1 space-y-1">
          <Label className="text-xs">
            مسار أو رابط {IMAGE_SLOTS.find((s) => s.key === activeSlot)?.label}
          </Label>
          <div className="flex gap-2">
            <Input
              value={currentUrl}
              onChange={(e) => assignSlotUrl(e.target.value)}
              dir="ltr"
              placeholder="<uuid>.webp أو https://..."
            />
            {currentUrl && activeSlot !== "main" && (
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => onVariantChange(activeSlot, "")}
                aria-label="إزالة صورة المتغير"
              >
                <Trash2 size={15} className="text-destructive" />
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
