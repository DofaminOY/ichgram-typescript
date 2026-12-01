import { createSlice } from "@reduxjs/toolkit";

/**
 * Разделяет снимки данных экземпляров одного экрана (например, комментарии
 * нескольких постов). Удаление области при размонтировании сохраняет прежний
 * жизненный цикл данных и не позволяет позднему ответу восстановить её.
 * Каждый домен имеет собственные действия и редьюсер.
 */
export function createViewSlice(name, createInitialView) {
    const fields = Object.keys(createInitialView());
    const reducers = {
        opened(state, { payload: { scope, initial } }) {
            state[scope] = initial;
        },
        closed(state, { payload: scope }) {
            delete state[scope];
        },
    };
    for (const field of fields) {
        const actionName = `${field}Changed`;
        reducers[actionName] = (state, { payload: { scope, value } }) => {
            if (Object.hasOwn(state, scope)) state[scope][field] = value;
        };
    }
    const slice = createSlice({ name, initialState: {}, reducers });
    return {
        name,
        reducer: slice.reducer,
        actions: slice.actions,
        fields,
        createInitialView,
        selectView: (state, scope) => state[name][scope],
    };
}

/** Функциональное обновление вычисляется thunk-ом, а не хранится в Redux. */
export function changeViewField(slice, scope, field, update) {
    return (dispatch, getState) => {
        const view = getState()[slice.name][scope];
        if (!view) return;
        const previous = view[field];
        const value = typeof update === "function" ? update(previous) : update;
        if (!Object.is(previous, value)) {
            dispatch(slice.actions[`${field}Changed`]({ scope, value }));
        }
    };
}
