import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router";
import { ApiError } from "./api";
import { AuthProvider, RequireRole } from "./auth";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { Layout } from "./components/Layout";
import "./index.css";
import { AuthPage } from "./pages/AuthPage";
import { CourtPage } from "./pages/CourtPage";
import { CourtsPage } from "./pages/CourtsPage";
import { ForgotPasswordPage, ResetPasswordPage, VerifyEmailPage } from "./pages/EmailPages";
import { MyBookingsPage } from "./pages/MyBookingsPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { NewCourtPage, OwnerCourtPage, OwnerCourtsPage } from "./pages/OwnerPages";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // "Not found" stays not found; only retry failures that may pass.
      retry: (count, err) => count < 2 && !(err instanceof ApiError && err.status >= 400 && err.status < 500),
    },
  },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <AuthProvider>
            <Routes>
              <Route element={<Layout />}>
                <Route index element={<CourtsPage />} />
                <Route path="courts/:id" element={<CourtPage />} />
                <Route path="login" element={<AuthPage key="login" mode="login" />} />
                <Route path="register" element={<AuthPage key="register" mode="register" />} />
                <Route path="forgot-password" element={<ForgotPasswordPage />} />
                <Route path="reset-password" element={<ResetPasswordPage />} />
                <Route path="verify-email" element={<VerifyEmailPage />} />
                <Route element={<RequireRole role="PLAYER" />}>
                  <Route path="bookings" element={<MyBookingsPage />} />
                </Route>
                <Route path="owner" element={<RequireRole role="OWNER" />}>
                  <Route index element={<OwnerCourtsPage />} />
                  <Route path="new" element={<NewCourtPage />} />
                  <Route path="courts/:id" element={<OwnerCourtPage />} />
                </Route>
                <Route path="*" element={<NotFoundPage />} />
              </Route>
            </Routes>
          </AuthProvider>
        </BrowserRouter>
      </QueryClientProvider>
    </ErrorBoundary>
  </StrictMode>,
);
