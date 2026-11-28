import { Route, Routes } from "react-router";
import { ProtectedRoute } from "./ProtectedRoute";
import { useAuth } from "../hooks/useAuth";
import { AppLayout } from "../layouts/AppLayout";
import { AuthLayout } from "../layouts/AuthLayout";
import { LoginPage } from "../pages/LoginPage";
import { RegisterPage } from "../pages/RegisterPage";
import { ResetPasswordPage } from "../pages/ResetPasswordPage";
import { HomePage } from "../pages/HomePage";
import { ExplorePage } from "../pages/ExplorePage";
import { ProfilePage } from "../pages/ProfilePage";
import { EditProfilePage } from "../pages/EditProfilePage";
import { PostPage } from "../pages/PostPage";
import { MessagesPage } from "../pages/MessagesPage";
import { NotFoundPage } from "../pages/NotFoundPage";

/** Оставляет страницы входа открытыми и защищает основные страницы приложения. */
export function AppRouter() {
    const { token } = useAuth();

    return (
        <Routes>
            <Route element={<AuthLayout />}>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />
                <Route path="/reset-password" element={<ResetPasswordPage />} />
                <Route path="/reset-password/new" element={<ResetPasswordPage newPassword />} />
            </Route>

            <Route element={<ProtectedRoute />}>
                <Route element={<AppLayout />}>
                    <Route path="/" element={<HomePage />} />
                    <Route path="/explore" element={<ExplorePage />} />
                    <Route path="/profile/:userId" element={<ProfilePage />} />
                    <Route path="/settings/profile" element={<EditProfilePage />} />
                    <Route path="/posts/:postId" element={<PostPage />} />
                    <Route path="/messages" element={<MessagesPage />} />
                    <Route path="/messages/:userId" element={<MessagesPage />} />
                    {/* Ошибка 404 для вошедшего пользователя сохраняет общую навигацию. */}
                    {token && <Route path="*" element={<NotFoundPage />} />}
                </Route>
            </Route>

            {/* Гостю доступна страница ошибки без защищённой навигации. */}
            {!token && (
                <Route
                    path="*"
                    element={
                        <main>
                            <NotFoundPage guest />
                        </main>
                    }
                />
            )}
        </Routes>
    );
}
