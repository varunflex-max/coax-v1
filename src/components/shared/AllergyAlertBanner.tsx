import { Alert } from "@/components/ui/Primitives";

export function AllergyAlertBanner({
  allergies,
  conditions,
}: {
  allergies?: string | null;
  conditions?: string | null;
}) {
  if (!allergies && !conditions) return null;

  return (
    <div
      className={`rounded-xl border-l-4 shadow-xs ${
        allergies ? "border-l-coax-danger" : "border-l-coax-warning"
      }`}
    >
      <Alert tone={allergies ? "danger" : "warning"} title="Clinical Safety Summary">
        <div className="flex flex-col gap-1.5 sm:flex-row sm:flex-wrap sm:gap-x-6 sm:gap-y-1.5">
          {allergies && (
            <p className="min-w-0 break-words">
              <span className="font-semibold">Allergies:</span> {allergies}
            </p>
          )}
          {conditions && (
            <p className="min-w-0 break-words">
              <span className="font-semibold">Medical Conditions:</span>{" "}
              {conditions}
            </p>
          )}
        </div>
      </Alert>
    </div>
  );
}
