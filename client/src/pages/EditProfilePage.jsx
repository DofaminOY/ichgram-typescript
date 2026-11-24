import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { usersApi } from "../api/usersApi";
import { EditProfileForm } from "../components/profile/EditProfileForm";
import { useAuth } from "../hooks/useAuth";
import styles from "./EditProfilePage.module.css";

/** Отображает форму из Figma, сохраняя существующий контракт загрузки аватара. */
export function EditProfilePage() {
    const { user, token, setSession, clearSession } = useAuth();
    const [logoutState, setLogoutState] = useState({ pending: false, error: "" });
    const navigate = useNavigate();
    const profileId = user?.id;
    const key = `${token ?? ""}:${profileId ?? ""}`;
    const activeKey = useRef(key);
    useEffect(() => {
        activeKey.current = key;
        return () => {
            activeKey.current = null;
        };
    }, [key]);
    const [state, setState] = useState({ key: null, profile: null, error: "" });
    const loading = state.key !== key;

    useEffect(() => {
        if (!profileId || !token) return undefined;
        let active = true;
        usersApi
            .getProfile(profileId, token)
            .then((result) => {
                if (active) setState({ key, profile: result.user, error: "" });
            })
            .catch((cause) => {
                if (active)
                    setState({
                        key,
                        profile: null,
                        error: cause.message || "Could not load profile.",
                    });
            });
        return () => {
            active = false;
        };
    }, [key, profileId, token]);

    /** Обновляет AuthContext только если JWT-сессия осталась прежней. */
    async function save(fields) {
        const result = await usersApi.updateProfile(fields, token);
        if (activeKey.current !== key) return;
        setSession({ ...user, ...result.user }, token);
        navigate("/profile/me");
    }

    /** Завершает серверную сессию, не маскируя сбой сети под успешный выход. */
    async function logout() {
        setLogoutState({ pending: true, error: "" });
        try {
            await clearSession();
        } catch (cause) {
            setLogoutState({
                pending: false,
                error: cause.message || "Could not log out. Try again.",
            });
        }
    }

    return (
        <div className={styles.page}>
            <section className={styles.content} aria-label="Edit profile">
                <h1 className={styles.heading}>Edit profile</h1>
                {loading && <p role="status">Loading profile...</p>}
                {!loading && state.error && (
                    <p role="alert" className={styles.error}>
                        {state.error}
                    </p>
                )}
                {!loading && state.profile && (
                    <EditProfileForm profile={state.profile} onSave={save} />
                )}
                {clearSession && (
                    <div className={styles.sessionActions}>
                        <button type="button" disabled={logoutState.pending} onClick={logout}>
                            {logoutState.pending ? "Logging out..." : "Log out"}
                        </button>
                        {logoutState.error && (
                            <p className={styles.error} role="alert">
                                {logoutState.error}
                            </p>
                        )}
                    </div>
                )}
            </section>
        </div>
    );
}
