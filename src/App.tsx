import { useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Toaster } from "sonner";
import { DemoRunner } from "@/demo/DemoRunner";
import { useLocale } from "@/i18n";
import { Shell } from "@/layout/Shell";
import { Ai } from "@/pages/Ai";
import { Alerts } from "@/pages/Alerts";
import { Dashboard } from "@/pages/Dashboard";
import { Fleet } from "@/pages/Fleet";
import { Incidents } from "@/pages/Incidents";
import { Login } from "@/pages/Login";
import { Reports } from "@/pages/Reports";
import { Video } from "@/pages/Video";
import { Runner } from "@/sim/Runner";
import { useApp } from "@/store/app";

export function App() {
  const user = useApp((s) => s.user);
  const locale = useLocale();
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  return (
    <BrowserRouter>
      <Runner />
      <Toaster theme="dark" position="top-right" richColors />
      {user ? (
        <>
          <DemoRunner />
          <Routes>
            <Route element={<Shell />}>
              <Route index element={<Dashboard />} />
              <Route path="incidents" element={<Incidents />} />
              <Route path="video" element={<Video />} />
              <Route path="ai" element={<Ai />} />
              <Route path="fleet" element={<Fleet />} />
              <Route path="alerts" element={<Alerts />} />
              <Route path="reports" element={<Reports />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </>
      ) : (
        <Routes>
          <Route path="*" element={<Login />} />
        </Routes>
      )}
    </BrowserRouter>
  );
}
