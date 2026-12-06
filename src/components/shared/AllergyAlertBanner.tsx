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
    <Alert tone={allergies ? "danger" : "warning"} title="Clinical Safety Summary">
      <div className="flex flex-wrap gap-x-6 gap-y-1">
        {allergies && (
          <p>
            <span className="font-semibold">Allergies:</span> {allergies}
          </p>
        )}
        {conditions && (
          <p>
            <span className="font-semibold">Medical Conditions:</span>{" "}
            {conditions}
          </p>
        )}
      </div>
    </Alert>
  );
}
