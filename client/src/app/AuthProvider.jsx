import { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { selectAuthPhase, selectSession } from "../store/authSlice";
import { extendSession, refreshSession, startSession } from "../store/authRuntime";
import styles from "./AuthProvider.module.css";

const WARNING_MS = 2 * 60 * 1000;

/** Управляет жизненным циклом серверной сессии и отображает её статус из Redux. */
export function AuthProvider({ children }) {
    const dispatch = useDispatch();
    const session = useSelector(selectSession);
    const phase = useSelector(selectAuthPhase);
    useEffect(() => {
        const stop = dispatch(startSession());
        return stop;
    }, [dispatch]);

    const warning = phase === "ready" && session.token && session.remainingMs <= WARNING_MS;
    const absoluteWarning = session.absoluteRemainingMs <= WARNING_MS;

    return (
        <>
            {phase === "restoring" ? (
                <p className={styles.status} role="status">
                    Restoring session...
                </p>
            ) : phase === "unavailable" ? (
                <div className={styles.status} role="alert">
                    <p>Could not verify your session. Check your connection.</p>
                    <button type="button" onClick={() => void dispatch(refreshSession())}>
                        Retry
                    </button>
                </div>
            ) : (
                <div key={session.sessionId ?? "guest"} className={styles.content}>
                    {children}
                </div>
            )}
            {warning && (
                <div className={styles.warning} role="status">
                    {absoluteWarning
                        ? "Your session will expire soon. You will need to sign in again."
                        : "Your session is about to expire. Stay active to continue."}
                    {!absoluteWarning && (
                        <button
                            type="button"
                            onClick={() => {
                                void dispatch(extendSession());
                            }}
                        >
                            Stay signed in
                        </button>
                    )}
                </div>
            )}
        </>
    );
}
