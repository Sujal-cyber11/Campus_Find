"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  createReportAction,
  type CreateReportFormState,
  type ReportFormField,
} from "@/lib/reports/actions";
import {
  CATEGORIES,
  getCategoryLabel,
  HANDOVER_METHODS,
  isSensitiveCategory,
  LOCATIONS,
  type HandoverMethod,
  type LocationCode,
  type ReportCategory,
  type ReportType,
} from "@/lib/reports/constants";
import {
  compressImageFile,
  isTotalPayloadWithinLimit,
  MAX_PHOTOS_PER_REPORT,
  PAYLOAD_TOO_LARGE_MESSAGE,
  prepareSelectedPhoto,
} from "@/lib/uploads/compress-client";
import { cn } from "@/lib/utils";

const PHOTO_ACCEPT_TYPES = "image/jpeg,image/png,image/webp,image/*";

const FIELD_FOCUS_ORDER: Array<{ field: ReportFormField; elementId: string }> = [
  { field: "category", elementId: "report-category" },
  { field: "title", elementId: "report-title" },
  { field: "description", elementId: "report-description" },
  { field: "location_code", elementId: "report-location" },
  { field: "location_detail", elementId: "report-location-detail" },
  { field: "incident_date", elementId: "report-incident-date" },
  { field: "photo", elementId: "report-photo-camera-btn" },
  { field: "handover_method", elementId: "report-handover-method-direct" },
  { field: "handover_note", elementId: "report-handover-note" },
  { field: "private_notes", elementId: "report-private-notes" },
];

interface AiSuggestion {
  source: "photo" | "improve";
  title: string;
  description: string;
  categoryHint?: ReportCategory;
}

const INITIAL_STATE: CreateReportFormState = {};

interface ReportFormShellProps {
  type: ReportType;
  todayIso: string;
  minDateIso: string;
}

function buildDescribedBy(
  baseId: string,
  hasHint: boolean,
  hasError: boolean,
): string | undefined {
  const ids: string[] = [];
  if (hasHint) {
    ids.push(`${baseId}-hint`);
  }
  if (hasError) {
    ids.push(`${baseId}-error`);
  }
  return ids.length > 0 ? ids.join(" ") : undefined;
}

export function ReportFormShell({
  type,
  todayIso,
  minDateIso,
}: ReportFormShellProps) {
  const [category, setCategory] = useState<string>("");
  const [title, setTitle] = useState<string>("");
  const [description, setDescription] = useState<string>("");
  const [locationCode, setLocationCode] = useState<string>("");
  const [locationDetail, setLocationDetail] = useState<string>("");
  const [incidentDate, setIncidentDate] = useState<string>(todayIso);
  const [privateNotes, setPrivateNotes] = useState<string>("");
  const [handoverNote, setHandoverNote] = useState<string>("");
  const [handoverMethod, setHandoverMethod] = useState<HandoverMethod | "">("");

  const [selectedPhotoFile, setSelectedPhotoFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [photoStatus, setPhotoStatus] = useState<string>("");
  const [isCompressingPhoto, setIsCompressingPhoto] = useState(false);
  const [clientPhotoError, setClientPhotoError] = useState<string | undefined>(
    undefined,
  );

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const photoSelectionSeqRef = useRef(0);
  const previewUrlRef = useRef<string | null>(null);

  const [aiSuggestion, setAiSuggestion] = useState<AiSuggestion | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [isSuggestingPhoto, setIsSuggestingPhoto] = useState(false);
  const [isImprovingText, setIsImprovingText] = useState(false);

  function estimateCurrentTextBytes(): number {
    return (
      (type.length +
        category.length +
        title.length +
        description.length +
        locationCode.length +
        locationDetail.length +
        incidentDate.length +
        privateNotes.length +
        handoverNote.length +
        handoverMethod.length) *
      2
    );
  }

  const [state, formAction, isPending] = useActionState(
    async (
      prevState: CreateReportFormState,
      formData: FormData,
    ): Promise<CreateReportFormState> => {
      if (selectedPhotoFile) {
        const textBytes = estimateCurrentTextBytes();
        if (!isTotalPayloadWithinLimit(selectedPhotoFile.size, textBytes)) {
          return {
            error: "Please fix the highlighted fields before submitting.",
            fieldErrors: { photo: [PAYLOAD_TOO_LARGE_MESSAGE] },
          };
        }
        formData.set("photo", selectedPhotoFile, selectedPhotoFile.name);
      } else {
        formData.delete("photo");
      }
      return createReportAction(prevState, formData);
    },
    INITIAL_STATE,
  );

  useEffect(() => {
    previewUrlRef.current = previewUrl;
  }, [previewUrl]);

  useEffect(() => {
    return () => {
      photoSelectionSeqRef.current += 1;
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!state.fieldErrors) {
      return;
    }

    for (const item of FIELD_FOCUS_ORDER) {
      const errors = state.fieldErrors[item.field];
      if (errors && errors.length > 0) {
        const element = document.getElementById(item.elementId);
        if (element instanceof HTMLElement) {
          element.focus();
        }
        break;
      }
    }
  }, [state]);

  const isFound = type === "found";
  const sensitiveSelected =
    category !== "" && isSensitiveCategory(category as ReportCategory);
  const isOtherLocation = (locationCode as LocationCode) === "other";

  const categoryError = state.fieldErrors?.category?.[0];
  const titleError = state.fieldErrors?.title?.[0];
  const descriptionError = state.fieldErrors?.description?.[0];
  const locationError = state.fieldErrors?.location_code?.[0];
  const locationDetailError = state.fieldErrors?.location_detail?.[0];
  const dateError = state.fieldErrors?.incident_date?.[0];
  const photoError = state.fieldErrors?.photo?.[0] ?? clientPhotoError;
  const handoverMethodError = state.fieldErrors?.handover_method?.[0];
  const handoverNoteError = state.fieldErrors?.handover_note?.[0];
  const privateNotesError = state.fieldErrors?.private_notes?.[0];

  function handleRemovePhoto() {
    photoSelectionSeqRef.current += 1;
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setSelectedPhotoFile(null);
    setPreviewUrl(null);
    setPhotoStatus("");
    setClientPhotoError(undefined);
    setAiError(null);
    if (aiSuggestion?.source === "photo") {
      setAiSuggestion(null);
    }
  }

  async function handlePhotoChange(event: React.ChangeEvent<HTMLInputElement>) {
    const pickedFiles = event.target.files;
    const file = pickedFiles?.[0];
    event.target.value = "";
    setAiError(null);

    if (!file) {
      return;
    }

    if (pickedFiles.length > MAX_PHOTOS_PER_REPORT) {
      setClientPhotoError("Only 1 photo can be attached per report.");
      return;
    }

    const seq = ++photoSelectionSeqRef.current;
    setIsCompressingPhoto(true);
    setPhotoStatus("Preparing photo...");
    setClientPhotoError(undefined);

    const outcome = await prepareSelectedPhoto({
      file,
      textBytes: estimateCurrentTextBytes(),
      previousPreviewUrl: previewUrlRef.current,
      deps: {
        compress: compressImageFile,
        createObjectUrl: (f) => URL.createObjectURL(f),
        revokeObjectUrl: (url) => URL.revokeObjectURL(url),
      },
    });

    if (seq !== photoSelectionSeqRef.current) {
      if (outcome.ok) {
        URL.revokeObjectURL(outcome.previewUrl);
      }
      return;
    }

    setIsCompressingPhoto(false);
    previewUrlRef.current = outcome.ok ? outcome.previewUrl : null;

    if (!outcome.ok) {
      setSelectedPhotoFile(null);
      setPreviewUrl(null);
      setPhotoStatus("");
      setClientPhotoError(outcome.errorMessage);
      return;
    }

    setClientPhotoError(undefined);
    setSelectedPhotoFile(outcome.file);
    setPreviewUrl(outcome.previewUrl);
    setPhotoStatus(outcome.statusMessage);
  }

  async function handleSuggestFromPhoto() {
    if (sensitiveSelected) {
      return;
    }
    if (!category) {
      setAiError("Please select a category above before using Suggest from photo.");
      return;
    }
    if (!selectedPhotoFile) {
      setAiError("Please choose a valid JPEG, PNG, or WebP photo first.");
      return;
    }

    setAiError(null);
    setIsSuggestingPhoto(true);
    try {
      const payload = new FormData();
      payload.set("category", category);
      payload.set("photo", selectedPhotoFile);

      const response = await fetch("/api/gemini/describe", {
        method: "POST",
        body: payload,
      });

      const body = (await response.json()) as {
        ok?: boolean;
        message?: string;
        data?: {
          titleSuggestion?: string;
          description?: string;
          categoryHint?: ReportCategory;
        };
      };

      if (!response.ok || !body.ok || !body.data) {
        setAiError(
          body.message ??
            "AI suggestions are unavailable right now. You can continue manually.",
        );
        return;
      }

      if (body.data.titleSuggestion && body.data.description) {
        setAiSuggestion({
          source: "photo",
          title: body.data.titleSuggestion,
          description: body.data.description,
          categoryHint: body.data.categoryHint,
        });
      }
    } catch {
      setAiError(
        "AI suggestions are unavailable right now. You can continue manually.",
      );
    } finally {
      setIsSuggestingPhoto(false);
    }
  }

  async function handleImproveDescription() {
    if (!category) {
      setAiError("Please select a category above before improving your text.");
      return;
    }
    if (title.trim().length < 3 || description.trim().length < 10) {
      setAiError(
        "Enter at least 3 characters for the title and 10 characters for the description first.",
      );
      return;
    }

    setAiError(null);
    setIsImprovingText(true);
    try {
      const response = await fetch("/api/gemini/improve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          title,
          description,
        }),
      });

      const body = (await response.json()) as {
        ok?: boolean;
        message?: string;
        data?: {
          improvedTitle?: string;
          improvedDescription?: string;
        };
      };

      if (!response.ok || !body.ok || !body.data) {
        setAiError(
          body.message ??
            "AI suggestions are unavailable right now. You can continue manually.",
        );
        return;
      }

      if (body.data.improvedTitle && body.data.improvedDescription) {
        setAiSuggestion({
          source: "improve",
          title: body.data.improvedTitle,
          description: body.data.improvedDescription,
        });
      }
    } catch {
      setAiError(
        "AI suggestions are unavailable right now. You can continue manually.",
      );
    } finally {
      setIsImprovingText(false);
    }
  }

  function handleApplySuggestion() {
    if (!aiSuggestion) {
      return;
    }
    setTitle(aiSuggestion.title);
    setDescription(aiSuggestion.description);
    if (
      aiSuggestion.categoryHint &&
      !isSensitiveCategory(aiSuggestion.categoryHint)
    ) {
      setCategory(aiSuggestion.categoryHint);
    }
    setAiSuggestion(null);
    setAiError(null);
  }

  return (
    <Card className="p-5 sm:p-7">
      <form action={formAction} noValidate className="space-y-6">
        <input type="hidden" name="type" value={type} />

        {state.error && (
          <Alert variant="error" title="Could not submit report">
            {state.error}
          </Alert>
        )}

        <Field
          label="Item category"
          htmlFor="report-category"
          hint="Choose the closest category for this item."
          error={categoryError}
          required
        >
          <Select
            id="report-category"
            name="category"
            value={category}
            onChange={(e) => {
              const nextCat = e.target.value;
              setCategory(nextCat);
              setAiError(null);
              if (
                nextCat !== "" &&
                isSensitiveCategory(nextCat as ReportCategory) &&
                aiSuggestion?.source === "photo"
              ) {
                setAiSuggestion(null);
              }
            }}
            required
            aria-invalid={categoryError ? true : undefined}
            aria-describedby={buildDescribedBy(
              "report-category",
              true,
              Boolean(categoryError),
            )}
          >
            <option value="">Select a category</option>
            {CATEGORIES.map((item) => (
              <option key={item.code} value={item.code}>
                {item.label}
              </option>
            ))}
          </Select>
        </Field>

        {sensitiveSelected && (
          <Alert variant="warning" title="Sensitive item notice">
            Do not type ID or card numbers. Photos in this category are kept
            private.
          </Alert>
        )}

        <Field
          label="Item title"
          htmlFor="report-title"
          hint="3 to 100 characters. Keep it clear and specific without personal numbers."
          error={titleError}
          required
        >
          <Input
            id="report-title"
            name="title"
            type="text"
            minLength={3}
            maxLength={100}
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={
              isFound
                ? "e.g., Black Casio scientific calculator"
                : "e.g., Blue spiral notebook with lab notes"
            }
            aria-invalid={titleError ? true : undefined}
            aria-describedby={buildDescribedBy(
              "report-title",
              true,
              Boolean(titleError),
            )}
          />
        </Field>

        <Field
          label="Public description"
          htmlFor="report-description"
          hint="10 to 1000 characters. Visible publicly—do not share phone numbers, emails, or ID numbers."
          error={descriptionError}
          required
        >
          <Textarea
            id="report-description"
            name="description"
            rows={4}
            minLength={10}
            maxLength={1000}
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe color, brand, size, or general condition."
            aria-invalid={descriptionError ? true : undefined}
            aria-describedby={buildDescribedBy(
              "report-description",
              true,
              Boolean(descriptionError),
            )}
          />
        </Field>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label={isFound ? "Where was it found?" : "Where was it last seen?"}
            htmlFor="report-location"
            error={locationError}
            required
          >
            <Select
              id="report-location"
              name="location_code"
              value={locationCode}
              onChange={(e) => {
                const next = e.target.value;
                setLocationCode(next);
                if (next !== "other") {
                  setLocationDetail("");
                }
              }}
              required
              aria-invalid={locationError ? true : undefined}
              aria-describedby={buildDescribedBy(
                "report-location",
                false,
                Boolean(locationError),
              )}
            >
              <option value="">Select campus location</option>
              {LOCATIONS.map((loc) => (
                <option key={loc.code} value={loc.code}>
                  {loc.label}
                </option>
              ))}
            </Select>
          </Field>

          <Field
            label={isFound ? "Date found" : "Date lost"}
            htmlFor="report-incident-date"
            hint="Within the last 90 days."
            error={dateError}
            required
          >
            <Input
              id="report-incident-date"
              name="incident_date"
              type="date"
              min={minDateIso}
              max={todayIso}
              required
              value={incidentDate}
              onChange={(e) => setIncidentDate(e.target.value)}
              aria-invalid={dateError ? true : undefined}
              aria-describedby={buildDescribedBy(
                "report-incident-date",
                true,
                Boolean(dateError),
              )}
            />
          </Field>
        </div>

        {isOtherLocation && (
          <Field
            label="Specify campus location"
            htmlFor="report-location-detail"
            hint="Up to 120 characters."
            error={locationDetailError}
            required
          >
            <Input
              id="report-location-detail"
              name="location_detail"
              type="text"
              maxLength={120}
              required
              value={locationDetail}
              onChange={(e) => setLocationDetail(e.target.value)}
              placeholder="e.g., Near Block 3 second-floor staircase"
              aria-invalid={locationDetailError ? true : undefined}
              aria-describedby={buildDescribedBy(
                "report-location-detail",
                true,
                Boolean(locationDetailError),
              )}
            />
          </Field>
        )}

        <Field
          label={isFound ? "Item photo" : "Item photo (optional)"}
          htmlFor="report-photo-camera-btn"
          hint="Take a photo or choose JPEG, PNG, or WebP (max 1 photo). Photos are compressed before upload, and ID card or wallet photos stay private."
          error={photoError}
          required={isFound}
        >
          <input
            ref={cameraInputRef}
            id="report-photo-camera"
            type="file"
            accept={PHOTO_ACCEPT_TYPES}
            capture="environment"
            tabIndex={-1}
            aria-hidden="true"
            onChange={handlePhotoChange}
            className="sr-only"
          />
          <input
            ref={galleryInputRef}
            id="report-photo-gallery"
            type="file"
            accept={PHOTO_ACCEPT_TYPES}
            tabIndex={-1}
            aria-hidden="true"
            onChange={handlePhotoChange}
            className="sr-only"
          />

          <div className="flex flex-wrap gap-2.5">
            <Button
              id="report-photo-camera-btn"
              type="button"
              variant="secondary"
              size="sm"
              disabled={isCompressingPhoto || isPending}
              aria-describedby={buildDescribedBy(
                "report-photo-camera-btn",
                true,
                Boolean(photoError),
              )}
              onClick={() => cameraInputRef.current?.click()}
              className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
            >
              Take a photo
            </Button>
            <Button
              id="report-photo-gallery-btn"
              type="button"
              variant="secondary"
              size="sm"
              disabled={isCompressingPhoto || isPending}
              aria-describedby={buildDescribedBy(
                "report-photo-camera-btn",
                true,
                Boolean(photoError),
              )}
              onClick={() => galleryInputRef.current?.click()}
              className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
            >
              Choose from gallery
            </Button>
          </div>

          <p aria-live="polite" className="mt-2 min-h-4 text-xs font-medium text-muted">
            {photoStatus}
          </p>

          {previewUrl && (
            <div className="mt-3 space-y-2 overflow-hidden rounded-xl border border-border bg-subtle p-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- Client-side blob: URL preview before upload */}
              <img
                src={previewUrl}
                alt="Selected item preview"
                width={640}
                height={360}
                className="max-h-56 w-auto rounded-lg object-contain"
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label="Remove selected photo"
                disabled={isCompressingPhoto || isPending}
                onClick={handleRemovePhoto}
                className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
              >
                Remove photo
              </Button>
            </div>
          )}
        </Field>

        <div className="space-y-3 rounded-xl border border-border-subtle bg-subtle/50 p-4">
          <div className="flex flex-wrap items-center gap-2">
            {!sensitiveSelected && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={isSuggestingPhoto}
                disabled={
                  !selectedPhotoFile ||
                  isCompressingPhoto ||
                  isSuggestingPhoto ||
                  isImprovingText ||
                  isPending
                }
                onClick={handleSuggestFromPhoto}
              >
                {isSuggestingPhoto ? "Analyzing photo..." : "Suggest from photo"}
              </Button>
            )}
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={isImprovingText}
              disabled={
                title.trim().length < 3 ||
                description.trim().length < 10 ||
                isSuggestingPhoto ||
                isImprovingText ||
                isPending
              }
              onClick={handleImproveDescription}
            >
              {isImprovingText ? "Improving text..." : "Improve my description"}
            </Button>
          </div>
          <p className="text-xs text-muted">
            Optional writing help powered by AI. Suggestions never overwrite your fields until you click Apply.
          </p>

          {aiError && (
            <Alert variant="warning" title="AI assistant notice">
              {aiError}
            </Alert>
          )}

          {aiSuggestion && (
            <Card className="space-y-3 border-navy/25 bg-surface p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-navy">
                AI suggestion: review before using
              </p>
              <div className="space-y-2 text-sm">
                {aiSuggestion.categoryHint && (
                  <p>
                    <span className="font-semibold text-muted">Suggested category: </span>
                    <span className="font-medium text-ink">
                      {getCategoryLabel(aiSuggestion.categoryHint)}
                    </span>
                  </p>
                )}
                <p>
                  <span className="font-semibold text-muted">Suggested title: </span>
                  <span className="font-medium text-ink">{aiSuggestion.title}</span>
                </p>
                <div>
                  <p className="font-semibold text-muted">Suggested description:</p>
                  <p className="mt-0.5 whitespace-pre-line text-ink">
                    {aiSuggestion.description}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={handleApplySuggestion}
                >
                  Apply
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setAiSuggestion(null)}
                >
                  Dismiss
                </Button>
              </div>
            </Card>
          )}
        </div>

        <Field
          label={
            isFound
              ? "Private verification details (optional)"
              : "Distinguishing characteristics (optional)"
          }
          htmlFor="report-private-notes"
          hint="Private: only you and admins can see this. Used to verify ownership claims."
          error={privateNotesError}
        >
          <Textarea
            id="report-private-notes"
            name="private_notes"
            rows={3}
            maxLength={1000}
            value={privateNotes}
            onChange={(e) => setPrivateNotes(e.target.value)}
            placeholder={
              isFound
                ? "Note a hidden sticker, serial detail, or contents only the owner would know."
                : "Describe a mark, sticker, or inside detail that proves it is yours."
            }
            aria-invalid={privateNotesError ? true : undefined}
            aria-describedby={buildDescribedBy(
              "report-private-notes",
              true,
              Boolean(privateNotesError),
            )}
          />
        </Field>

        {isFound && (
          <>
            <fieldset
              className="space-y-2.5"
              aria-describedby={buildDescribedBy(
                "report-handover-method",
                false,
                Boolean(handoverMethodError),
              )}
            >
              <legend className="text-sm font-semibold text-ink">
                Handover preference
                <span className="ml-1 text-danger-ink" aria-hidden="true">
                  *
                </span>
              </legend>
              <div className="space-y-2">
                {HANDOVER_METHODS.map((method) => {
                  const radioId = `report-handover-method-${method.code}`;
                  const checked = handoverMethod === method.code;
                  return (
                    <label
                      key={method.code}
                      htmlFor={radioId}
                      className={cn(
                        "flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-sm transition-colors",
                        checked
                          ? "border-found bg-found-soft text-found-ink"
                          : "border-border bg-surface text-ink hover:bg-subtle",
                      )}
                    >
                      <input
                        id={radioId}
                        type="radio"
                        name="handover_method"
                        value={method.code}
                        checked={checked}
                        onChange={() => setHandoverMethod(method.code)}
                        required
                        className="mt-0.5 h-4 w-4 accent-found"
                      />
                      <span className="font-medium">{method.label}</span>
                    </label>
                  );
                })}
              </div>
              {handoverMethodError && (
                <p
                  id="report-handover-method-error"
                  role="alert"
                  className="text-xs font-medium text-danger-ink"
                >
                  {handoverMethodError}
                </p>
              )}
              <p className="text-xs text-muted">
                CampusFind is an independent student project and is not operated
                by ADGIPS.
              </p>
            </fieldset>

            <Field
              label="Handover instructions (optional)"
              htmlFor="report-handover-note"
              hint="Private: only you and admins can see this. Used to verify ownership claims."
              error={handoverNoteError}
            >
              <Textarea
                id="report-handover-note"
                name="handover_note"
                rows={3}
                maxLength={500}
                value={handoverNote}
                onChange={(e) => setHandoverNote(e.target.value)}
                placeholder="e.g., Left at Block 2 ground-floor security desk, or meet near Central Library entrance between 1–2 PM."
                aria-invalid={handoverNoteError ? true : undefined}
                aria-describedby={buildDescribedBy(
                  "report-handover-note",
                  true,
                  Boolean(handoverNoteError),
                )}
              />
            </Field>
          </>
        )}

        <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted">
            Your email is never shown on public listings.
          </p>
          <Button
            type="submit"
            variant={isFound ? "found" : "lost"}
            size="lg"
            loading={isPending}
            disabled={isCompressingPhoto || isPending}
          >
            {isPending
              ? "Submitting..."
              : isFound
                ? "Post found report"
                : "Post lost report"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
