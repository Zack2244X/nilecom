import { Card, SectionTitle, StatusBadge } from "../../components/ui";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../auth/AuthContext";
import { useMyLines } from "./Home";

export default function Profile() {
  const { t } = useTranslation();
  const { profile, language } = useAuth();
  const linesQuery = useMyLines();

  return (
    <div className="mx-auto max-w-lg space-y-4" data-testid="profile-page">
      <h1 className="text-2xl font-extrabold">{t("profile.title")}</h1>
      <Card className="space-y-3">
        <dl className="space-y-3 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted">{t("profile.name")}</dt>
            <dd className="font-semibold">{profile?.name}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted">{t("profile.email")}</dt>
            <dd dir="ltr">{profile?.email ?? "-"}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted">{t("profile.status")}</dt>
            <dd>
              <StatusBadge status={profile?.status ?? "Active"} />
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted">{t("profile.lines")}</dt>
            <dd className="num">{linesQuery.data?.length ?? 0}</dd>
          </div>
        </dl>
      </Card>
      <SectionTitle>{t("nav.home")}</SectionTitle>
      <p className="text-xs text-muted num">{t("common.lastUpdated")}: {new Date().toLocaleString(language === "ar" ? "ar-EG" : "en-GB")}</p>
      <span className="hidden">{language}</span>
    </div>
  );
}
