"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import ShopNav from "@/components/ShopNav";
import {
  Settings,
  MapPin,
  Phone,
  Mail,
  Save,
  LogOut,
  Loader2,
  Camera,
  Tag,
  X,
  Bell,
  CalendarCheck,
} from "lucide-react";
import { useAuthStore } from "@/store/authStore";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import InstallAppButton from "@/components/pwa/InstallAppButton";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import { useShop, updateShop } from "@/hooks/useApi";
import { useUpload } from "@/hooks/useUpload";
import UploadProgressBar from "@/components/UploadProgressBar";
import VerificationSection from "@/components/VerificationSection";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import ImageWithFallback from "@/components/ImageWithFallback";
import { DEFAULT_SHOP_COVER } from "@/lib/placeholders";
import {
  parseDayHours,
  SHOP_DAYS,
  DEFAULT_SHOP_HOURS,
  toModelHours,
} from "@/lib/shopHours";

const ALL_SPECIALTIES = [
  "Electronics",
  "Fashion",
  "Food & Groceries",
  "Home & Garden",
  "Health & Beauty",
  "Sports",
  "Automotive",
  "Books",
  "Toys",
  "Baby & Kids",
  "Furniture",
  "Jewelry",
  "Phone Accessories",
  "Computer Repair",
  "Tailoring",
  "Photography",
  "Services",
];

export default function ShopSettingsPage() {
  const router = useRouter();
  const { user, logout, updateUser } = useAuthStore();
  const { data: shopData, loading, refetch } = useShop(user?.id || null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [shopForm, setShopForm] = useState({
    name: "",
    description: "",
    locationId: "",
    physicalAddress: "",
    coordinates: null as { lat: number; lng: number } | null,
    phone: "",
    email: "",
    specialties: [] as string[],
    coverImage: "",
    profileImage: "",
    hours: Object.fromEntries(
      SHOP_DAYS.map((d) => [d, DEFAULT_SHOP_HOURS[d].open + " - " + DEFAULT_SHOP_HOURS[d].close])
    ) as Record<string, string>,
  });
  const [closedDays, setClosedDays] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [locatingShop, setLocatingShop] = useState(false);
  const [shopCoordinates, setShopCoordinates] = useState<{ lat: number; lng: number; accuracy: number | null } | null>(null);
  const { upload: uploadFile, uploading, progress: uploadProgress, error: uploadError } = useUpload({ folder: "pakalale/shop" });
  const [locations, setLocations] = useState<
    Array<{ id: string; name: string; slug: string }>
  >([]);
  const [showSpecialtyPicker, setShowSpecialtyPicker] = useState(false);
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);

  // Check notification permission on mount
  useEffect(() => {
    if (typeof Notification !== "undefined") {
      setNotificationsEnabled(Notification.permission === "granted");
    }
  }, []);

  // Fetch locations
  useEffect(() => {
    fetch("/api/locations")
      .then((r) => r.json())
      .then((data) => setLocations(data.locations || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (shopData?.shop) {
      const s = shopData.shop;
      setClosedDays(
        Object.fromEntries(
          SHOP_DAYS.map((day) => [day, parseDayHours(s.hours?.[day], DEFAULT_SHOP_HOURS[day]).closed])
        )
      );
      setShopForm({
        name: s.name || "",
        description: s.description || "",
        locationId: s.locationId || "",
        physicalAddress: s.physicalAddress || "",
        coordinates: s.coordinates ?? null,
        phone: typeof s.contact === "object" ? s.contact.phone : "",
        email: typeof s.contact === "object" ? s.contact.email : "",
        specialties: s.specialties || [],
        coverImage: s.coverImage || "",
        profileImage: s.profileImage || "",
        hours: Object.fromEntries(
          SHOP_DAYS.map((day) => {
            const parsed = parseDayHours(s.hours?.[day], DEFAULT_SHOP_HOURS[day]);
            return [day, `${parsed.open} - ${parsed.close}`];
          })
        ) as Record<string, string>,
      });
      setShopCoordinates(s.coordinates ? { ...s.coordinates, accuracy: null } : null);
    }
  }, [shopData]);

  const handleLogout = () => {
    logout();
    router.push("/");
  };

  const handleImageUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    type: "profileImage" | "coverImage"
  ) => {
    const input = e.target;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    const result = await uploadFile(file);
    if (result?.url) {
      setShopForm((p) => ({ ...p, [type]: result.url }));
    }
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const toggleSpecialty = (specialty: string) => {
    setShopForm((p) => ({
      ...p,
      specialties: p.specialties.includes(specialty)
        ? p.specialties.filter((s) => s !== specialty)
        : [...p.specialties, specialty],
    }));
  };

  const captureShopLocation = () => {
    if (!navigator.geolocation) {
      toast.error("This browser cannot access GPS location");
      return;
    }

    setLocatingShop(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const accuracy = Math.round(coords.accuracy);
        if (
          !Number.isFinite(coords.latitude) ||
          !Number.isFinite(coords.longitude) ||
          !Number.isFinite(accuracy) ||
          accuracy > 75
        ) {
          toast.error(`GPS accuracy is ±${accuracy} m. Move outdoors and retry for a more precise shop pin.`);
          setLocatingShop(false);
          return;
        }
        setShopCoordinates({ lat: coords.latitude, lng: coords.longitude, accuracy });
        toast.success(`GPS pin captured (±${accuracy} m). Save changes to publish it.`);
        setLocatingShop(false);
      },
      (error) => {
        const message = error.code === error.PERMISSION_DENIED
          ? "Allow location access in your browser settings, then try again."
          : error.code === error.TIMEOUT
            ? "GPS did not return a fix in time. Move outdoors and try again."
            : "Could not get a GPS fix. Make sure location services are enabled.";
        toast.error(message);
        setLocatingShop(false);
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 30_000 }
    );
  };

  const handleSave = async () => {
    if (!user?.id) return;
    setSaving(true);
    try {
      await updateShop(user.id, {
        name: shopForm.name,
        description: shopForm.description,
        locationId: shopForm.locationId,
        physicalAddress: shopForm.physicalAddress,
        ...(shopCoordinates ? { coordinates: { lat: shopCoordinates.lat, lng: shopCoordinates.lng } } : {}),
        contact: {
          phone: shopForm.phone,
          email: shopForm.email,
        },
        specialties: shopForm.specialties,
        coverImage: shopForm.coverImage,
        profileImage: shopForm.profileImage,
        hours: toModelHours(shopForm.hours, closedDays),
      });
      toast.success("Shop settings saved");
      // Sync profileImage to auth store so avatar updates everywhere
      if (shopForm.profileImage && shopForm.profileImage !== user.avatar) {
        updateUser({ avatar: shopForm.profileImage });
      }
      refetch();
    } catch (e) {
      console.error("Failed to save:", e);
      toast.error(e instanceof Error ? e.message : "Could not save your shop settings");
    } finally {
      setSaving(false);
    }
  };

  // "No off day" means every day has hours and none is marked closed.
  const openEveryDay = SHOP_DAYS.every(
    (day) => !closedDays[day] && Boolean(shopForm.hours[day]?.trim())
  );

  return (
    <div className="min-h-screen bg-background">
      <ShopNav />
      <main className="mx-auto max-w-4xl space-y-4 p-3 sm:p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold flex items-center gap-2">
            <Settings className="h-5 w-5 text-brand" />
            Shop Settings
          </h2>
          <Button variant="destructive" size="sm" onClick={handleLogout}>
            <LogOut className="h-4 w-4 mr-1" />
            Logout
          </Button>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-brand" />
          </div>
        ) : (
          <>
            {/* Profile Photo & Cover */}
            <Card className="bg-card border-border overflow-hidden">
              <CardContent className="p-0">
                {/* Cover Image */}
                <div className="relative h-32 bg-gradient-to-r from-primary/20 to-amber-golden/20">
                  <ImageWithFallback src={shopForm.coverImage} fallbackSrc={DEFAULT_SHOP_COVER} alt="Shop cover" className="w-full h-full object-cover" />
                  <button
                    onClick={() => {
                      fileInputRef.current?.setAttribute(
                        "data-type",
                        "coverImage"
                      );
                      fileInputRef.current?.click();
                    }}
                    className="absolute inset-0 flex items-center justify-center bg-black/30 opacity-0 hover:opacity-100 transition-opacity"
                  >
                    <Camera className="h-6 w-6 text-white" />
                  </button>
                </div>

                {/* Profile Photo */}
                <div className="px-4 -mt-10 relative">
                  <div className="relative w-20 h-20 rounded-full border-4 border-background overflow-hidden bg-muted">
                    <ImageWithFallback src={shopForm.profileImage} fallbackSrc={DEFAULT_SHOP_COVER} alt="Shop profile" className="w-full h-full object-cover" />
                    <button
                      onClick={() => {
                        fileInputRef.current?.setAttribute(
                          "data-type",
                          "profileImage"
                        );
                        fileInputRef.current?.click();
                      }}
                      className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 hover:opacity-100 transition-opacity rounded-full"
                    >
                      <Camera className="h-4 w-4 text-white" />
                    </button>
                  </div>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const type = fileInputRef.current?.getAttribute(
                      "data-type"
                    ) as "profileImage" | "coverImage";
                    if (type) handleImageUpload(e, type);
                  }}
                />
              </CardContent>
            </Card>
            <UploadProgressBar uploading={uploading} progress={uploadProgress} error={uploadError} />

            {/* Shop Details */}
            <Card className="bg-card border-border">
              <CardContent className="p-4 space-y-4">
                <div className="space-y-1.5">
                  <Label className="text-xs">Shop Name</Label>
                  <Input
                    value={shopForm.name}
                    onChange={(e) =>
                      setShopForm((p) => ({ ...p, name: e.target.value }))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Description</Label>
                  <Textarea
                    value={shopForm.description}
                    onChange={(e) =>
                      setShopForm((p) => ({
                        ...p,
                        description: e.target.value,
                      }))
                    }
                    rows={3}
                    className="resize-none"
                  />
                </div>

                {/* Specialties */}
                <div className="space-y-1.5">
                  <Label className="text-xs">Specialties</Label>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {shopForm.specialties.map((s) => (
                      <Badge
                        key={s}
                        variant="secondary"
                        className="text-[10px] cursor-pointer hover:bg-destructive/10"
                        onClick={() => toggleSpecialty(s)}
                      >
                        {s}
                        <X className="h-2.5 w-2.5 ml-1" />
                      </Badge>
                    ))}
                  </div>
                  <button
                    onClick={() => setShowSpecialtyPicker(!showSpecialtyPicker)}
                    className="flex items-center gap-1.5 text-xs text-brand hover:text-brand/80"
                  >
                    <Tag className="h-3 w-3" />
                    {shopForm.specialties.length === 0
                      ? "Add specialties"
                      : "Add more"}
                  </button>
                  {showSpecialtyPicker && (
                    <div className="flex flex-wrap gap-1.5 p-2 bg-muted/50 rounded-lg">
                      {ALL_SPECIALTIES.filter(
                        (s) => !shopForm.specialties.includes(s)
                      ).map((s) => (
                        <button
                          key={s}
                          onClick={() => toggleSpecialty(s)}
                          className="px-2 py-1 bg-background border border-border rounded text-[10px] hover:border-primary/50 transition-colors"
                        >
                          + {s}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Location</Label>
                    <div className="relative">
                      <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <select
                        value={shopForm.locationId}
                        onChange={(e) =>
                          setShopForm((p) => ({
                            ...p,
                            locationId: e.target.value,
                          }))
                        }
                        className="w-full pl-10 pr-4 py-2 bg-muted border border-border rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                      >
                        <option value="">Select location</option>
                        {locations.map((loc) => (
                          <option key={loc.id} value={loc.id}>
                            {loc.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Phone</Label>
                    <div className="relative">
                      <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input
                        value={shopForm.phone}
                        onChange={(e) =>
                          setShopForm((p) => ({
                            ...p,
                            phone: e.target.value,
                          }))
                        }
                        className="pl-10"
                      />
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold">Fixed shop map pin</p>
                      <p className="mt-0.5 text-[10px] text-muted-foreground">
                        {shopCoordinates
                          ? shopCoordinates.accuracy === null
                            ? "A GPS pin is saved for this storefront."
                            : `GPS fix captured with ±${shopCoordinates.accuracy} m accuracy.`
                          : "No GPS pin saved yet."}
                      </p>
                    </div>
                  </div>
                  <Button type="button" size="sm" variant="outline" onClick={captureShopLocation} disabled={locatingShop || saving}>
                    {locatingShop ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <MapPin className="mr-1.5 h-4 w-4" />}
                    {locatingShop ? "Getting GPS fix..." : shopCoordinates ? "Refresh GPS pin" : "Set from GPS"}
                  </Button>
                  <p className="basis-full text-[10px] text-muted-foreground">
                    Capture this while at the storefront. Uses device GPS; manual coordinates are not accepted.
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Email</Label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      type="email"
                      value={shopForm.email}
                      onChange={(e) =>
                        setShopForm((p) => ({
                          ...p,
                          email: e.target.value,
                        }))
                      }
                      className="pl-10"
                    />
                  </div>
                </div>

                <Separator />

                {/* Notifications */}
                <div className="flex items-center justify-between py-2">
                  <div className="flex items-center gap-2">
                    <Bell className="h-4 w-4 text-brand" />
                    <div>
                      <span className="text-sm font-medium">Push Notifications</span>
                      <p className="text-[10px] text-muted-foreground">Get notified about new orders and messages</p>
                    </div>
                  </div>
                  <button
                    onClick={async () => {
                      if (typeof Notification === "undefined") {
                        alert("Notifications are not supported in this browser");
                        return;
                      }
                      if (Notification.permission === "granted") {
                        setNotificationsEnabled(!notificationsEnabled);
                      } else if (Notification.permission !== "denied") {
                        const permission = await Notification.requestPermission();
                        setNotificationsEnabled(permission === "granted");
                      } else {
                        alert("Notifications are blocked. Please enable them in your browser settings.");
                      }
                    }}
                    className={`relative w-11 h-6 rounded-full transition-colors ${notificationsEnabled ? "bg-primary" : "bg-muted"}`}
                  >
                    <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full transition-transform ${notificationsEnabled ? "translate-x-5" : ""}`} />
                  </button>
                </div>

                <InstallAppButton className="w-full" />

                <Separator />

                {/* Working Hours */}
                <div>
                  <div className="mb-2 flex items-start justify-between gap-3">
                    <div>
                      <Label className="text-xs block">Working Hours</Label>
                      <p className="text-[10px] text-muted-foreground">
                        Pick a preset for each day, or type your own hours. Mark a day closed when you are not trading.
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-pressed={openEveryDay}
                      title="Open all seven days"
                      onClick={() => {
                        if (openEveryDay) return;
                        setClosedDays({});
                        setShopForm((p) => ({
                          ...p,
                          hours: Object.fromEntries(
                            SHOP_DAYS.map((day) => [
                              day,
                              p.hours[day]?.trim() ||
                                `${DEFAULT_SHOP_HOURS[day].open} - ${DEFAULT_SHOP_HOURS[day].close}`,
                            ])
                          ),
                        }));
                      }}
                      className={`flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[10px] font-medium transition-colors ${
                        openEveryDay
                          ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-500"
                          : "border-border bg-background text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <CalendarCheck className="h-3 w-3" />
                      No off day
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                    {SHOP_DAYS.map((day) => {
                      const current = shopForm.hours[day] || "";
                      const isClosed = Boolean(closedDays[day]);
                      const presetOptions = [
                        { label: "08:00 - 18:00", value: "08:00 - 18:00", days: ["monday", "tuesday", "wednesday", "thursday"] },
                        { label: "08:00 - 19:00", value: "08:00 - 19:00", days: ["friday"] },
                        { label: "09:00 - 19:00", value: "09:00 - 19:00", days: ["saturday"] },
                        { label: "10:00 - 15:00", value: "10:00 - 15:00", days: ["sunday"] },
                      ].filter((p) => p.days.includes(day));

                      return (
                        <div key={day} className={`space-y-1 ${isClosed ? "opacity-70" : ""}`}>
                          <div className="flex items-center justify-between gap-1">
                            <p className="text-[10px] text-muted-foreground capitalize">{day}</p>
                            <button
                              type="button"
                              aria-pressed={isClosed}
                              onClick={() => setClosedDays((p) => ({ ...p, [day]: !p[day] }))}
                              className={`rounded px-1.5 py-0.5 text-[9px] font-medium transition-colors ${
                                isClosed
                                  ? "bg-destructive/10 text-destructive"
                                  : "bg-emerald-500/10 text-emerald-500"
                              }`}
                            >
                              {isClosed ? "Closed" : "Open"}
                            </button>
                          </div>
                          <div className="flex gap-1">
                            {presetOptions.map((preset) => (
                              <button
                                key={preset.value}
                                type="button"
                                disabled={isClosed}
                                onClick={() =>
                                  setShopForm((p) => ({
                                    ...p,
                                    hours: { ...p.hours, [day]: preset.value },
                                  }))
                                }
                                className={`flex-1 text-[10px] px-1.5 py-1 rounded border transition-colors disabled:cursor-not-allowed ${
                                  current === preset.value
                                    ? "border-primary bg-primary/10 text-brand font-semibold"
                                    : "border-border bg-background hover:border-primary/30"
                                }`}
                              >
                                {preset.label}
                              </button>
                            ))}
                          </div>
                          <Input
                            value={current}
                            disabled={isClosed}
                            onChange={(e) =>
                              setShopForm((p) => ({
                                ...p,
                                hours: { ...p.hours, [day]: e.target.value },
                              }))
                            }
                            className="text-[10px] h-7"
                            placeholder="HH:MM - HH:MM"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>

                <Button
                  className="w-full bg-primary text-primary-foreground hover:bg-primary/90"
                  onClick={handleSave}
                  disabled={saving || uploading || locatingShop}
                >
                  {saving || uploading || locatingShop ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-1" />
                  ) : (
                    <Save className="h-4 w-4 mr-1" />
                  )}
                  {locatingShop ? "Getting GPS fix..." : uploading ? "Uploading image..." : saving ? "Saving..." : "Save Changes"}
                </Button>
              </CardContent>
            </Card>

            {/* Appearance */}
            <Card className="bg-card border-border">
              <CardContent className="p-4 space-y-3">
                <div>
                  <span className="text-sm font-medium">Appearance</span>
                  <p className="text-[10px] text-muted-foreground">
                    The light theme is applied everywhere by default. Switch back to the dark theme any time.
                  </p>
                </div>
                <ThemeToggle />
              </CardContent>
            </Card>

            {/* Verification Documents */}
            <VerificationSection shopData={shopData} refetch={refetch} />
          </>
        )}
      </main>
    </div>
  );
}
