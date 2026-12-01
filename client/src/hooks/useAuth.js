import { useMemo } from "react";
import { useDispatch, useSelector } from "react-redux";
import { selectUser, selectToken } from "../store/authSlice";
import { saveSession, endSession, checkSession } from "../store/authRuntime";

/** Сохраняет прежний интерфейс авторизации, читая данные из Redux. */
export function useAuth() {
    const dispatch = useDispatch();
    const user = useSelector(selectUser);
    const token = useSelector(selectToken);
    const commands = useMemo(
        () => ({
            setSession: (nextUser, nextToken) => dispatch(saveSession(nextUser, nextToken)),
            clearSession: () => dispatch(endSession()),
            recheckSession: () => dispatch(checkSession()),
        }),
        [dispatch],
    );
    return useMemo(() => ({ user, token, ...commands }), [user, token, commands]);
}
