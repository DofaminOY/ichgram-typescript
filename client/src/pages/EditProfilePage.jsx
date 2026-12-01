import { useViewState } from "../store/useViewState";
import { editProfileSlice } from "../store/viewSlices";
import { useEffect, useRef } from "react";
import { useNavigate } from "react-router";
import { usersApi } from "../api/usersApi";
import { EditProfileForm } from "../components/profile/EditProfileForm";
import { LogoutButton } from "../components/auth/LogoutButton";
import { useAuth } from "../hooks/useAuth";
import styles from "./EditProfilePage.module.css";

/** Отображает форму из Figma, сохраняя существующий контракт загрузки аватара. */
export function EditProfilePage() {
    const { user, token, setSession, clearSession } = useAuth();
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
    const [{ state }, { setState }] = useViewState(editProfileSlice);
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
    }, [key, profileId, token, setState]);

    /** Обновляет данные авторизации в Redux только если JWT-сессия осталась прежней. */
    async function save(fields) {
        const result = await usersApi.updateProfile(fields, token);
        if (activeKey.current !== key) return;
        setSession({ ...user, ...result.user }, token);
        navigate("/profile/me");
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
                        <LogoutButton showIcon={false} />
                    </div>
                )}
            </section>
        </div>
    );
}
