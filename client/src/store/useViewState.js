import { useId, useLayoutEffect, useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { changeViewField } from "./createViewSlice";

/** Подключает область данных к Redux и сохраняет независимость экземпляров экрана. */
export function useViewState(slice, initialize) {
    const scope = useId();
    const dispatch = useDispatch();
    // Начальные параметры экземпляра неизменны; все рабочие данные живут в store.
    const [initial] = useState(() => ({ ...slice.createInitialView(), ...initialize?.() }));
    const view = useSelector((state) => slice.selectView(state, scope) ?? initial);

    useLayoutEffect(() => {
        dispatch(slice.actions.opened({ scope, initial }));
        return () => {
            dispatch(slice.actions.closed(scope));
        };
    }, [dispatch, slice, scope, initial]);

    const actions = useMemo(
        () =>
            Object.fromEntries(
                slice.fields.map((field) => [
                    `set${field.charAt(0).toUpperCase()}${field.slice(1)}`,
                    (update) => dispatch(changeViewField(slice, scope, field, update)),
                ]),
            ),
        [dispatch, slice, scope],
    );
    return [view, actions];
}
