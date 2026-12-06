import { useRef, useState } from "react";
import { useAuth } from "../../hooks/useAuth";
import { Icon } from "../ui/Icon";
import styles from "./LogoutButton.module.css";

/** Использует существующий серверный выход, не очищая сессию при сетевой ошибке. */
export function LogoutButton({ className = "", labelClassName = "", showIcon = true }) {
    const { user, clearSession } = useAuth();
    const pendingRef = useRef(false);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState("");

    async function logout() {
        if (pendingRef.current || typeof clearSession !== "function") return;
        pendingRef.current = true;
        setPending(true);
        setError("");
        try {
            await clearSession();
            // ProtectedRoute сам перенаправит на страницу входа после отзыва сессии.
        } catch {
            setError("Could not log out. Try again.");
        } finally {
            pendingRef.current = false;
            setPending(false);
        }
    }

    if (!user || typeof clearSession !== "function") return null;
    const label = pending ? "Logging out..." : "Log out";

    return (
        <div className={styles.root}>
            <button
                type="button"
                className={[styles.button, className].filter(Boolean).join(" ")}
                disabled={pending}
                aria-busy={pending}
                aria-label={label}
                title={label}
                onClick={logout}
            >
                {showIcon && <Icon name="logout" />}
                <span className={labelClassName}>{label}</span>
            </button>
            {error && (
                <p className={styles.error} role="alert">
                    {error}
                </p>
            )}
        </div>
    );
}
