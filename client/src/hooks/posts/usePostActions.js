import { useState } from "react";
import { postsApi } from "../../api/postsApi";

/** Управляет меню, редактором и удалением публикации. */
export function usePostActions({
    post,
    token,
    isOwner,
    onPostUpdate,
    onPostDelete,
    view,
    actions,
}) {
    const { deletingPost, deleteError } = view;
    const { setDeletingPost, setDeleteError } = actions;
    const [postActionsOpen, setPostActionsOpen] = useState(false);
    const [editingPost, setEditingPost] = useState(false);

    function openActions() {
        setDeleteError("");
        setPostActionsOpen(true);
    }

    function closeActions() {
        if (!deletingPost) setPostActionsOpen(false);
    }

    function openEditor() {
        setPostActionsOpen(false);
        setEditingPost(true);
    }

    function closeEditor() {
        setEditingPost(false);
    }

    function completeEdit(updated) {
        onPostUpdate(post.id, updated);
        setEditingPost(false);
    }

    /** Удаляет пост через существующий защищённый серверный маршрут. */
    async function deleteOwnPost() {
        if (!token || !isOwner || deletingPost) return;
        setDeletingPost(true);
        setDeleteError("");
        try {
            await postsApi.deletePost(post.id, token);
            onPostDelete(post.id);
        } catch (cause) {
            setDeleteError(cause.message || "Could not delete the post.");
        } finally {
            setDeletingPost(false);
        }
    }

    return {
        postActionsOpen,
        editingPost,
        deletingPost,
        deleteError,
        openActions,
        closeActions,
        openEditor,
        closeEditor,
        completeEdit,
        deleteOwnPost,
    };
}
