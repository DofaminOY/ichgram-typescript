import { useEffect, useState } from "react";
/** Возвращает значение с задержкой, сбрасывая предыдущий таймер при изменении данных. */
export function useDebouncedValue(value, delay = 300) {
    const [debounced, setDebounced] = useState(value);
    useEffect(() => {
        const id = setTimeout(() => setDebounced(value), delay);
        return () => clearTimeout(id);
    }, [value, delay]);
    return debounced;
}
