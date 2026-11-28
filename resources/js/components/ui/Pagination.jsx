import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export default function Pagination({
    currentPage,
    totalPages,
    totalItems,
    itemsPerPage,
    onPageChange,
    itemLabel = 'image',
}) {
    const startItem = (currentPage - 1) * itemsPerPage + 1;
    const endItem = Math.min(currentPage * itemsPerPage, totalItems);
    const pluralLabel = `${itemLabel}${totalItems !== 1 ? 's' : ''}`;

    const getPageNumbers = () => {
        const pages = [];
        const maxVisible = 5;

        if (totalPages <= maxVisible + 2) {
            for (let i = 1; i <= totalPages; i++) {
                pages.push(i);
            }
        } else {
            pages.push(1);

            if (currentPage > 3) {
                pages.push('...');
            }

            const start = Math.max(2, currentPage - 1);
            const end = Math.min(totalPages - 1, currentPage + 1);

            for (let i = start; i <= end; i++) {
                pages.push(i);
            }

            if (currentPage < totalPages - 2) {
                pages.push('...');
            }

            pages.push(totalPages);
        }

        return pages;
    };

    if (totalPages <= 1) {
        return (
            <div className="text-sm text-foreground/60 text-center py-1">
                Showing {totalItems} {pluralLabel}
            </div>
        );
    }

    return (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 sm:gap-4 py-1 w-full max-w-full">
            <div className="text-xs sm:text-sm text-foreground/60 text-center sm:text-left">
                Showing {startItem}-{endItem} of {totalItems} {pluralLabel}
            </div>

            <div className="flex items-center justify-center flex-wrap sm:flex-nowrap gap-1 sm:gap-1.5 max-w-full">
                <button
                    type="button"
                    onClick={() => onPageChange(currentPage - 1)}
                    disabled={currentPage === 1}
                    aria-label="Previous page"
                    title="Previous page"
                    className="w-8 h-8 sm:w-9 sm:h-9 shrink-0 inline-flex items-center justify-center rounded-lg text-sm font-medium transition-all disabled:opacity-40 disabled:cursor-not-allowed hover:bg-card-bg border border-card-border text-foreground/80 hover:text-foreground cursor-pointer"
                >
                    <ChevronLeft className="w-4 h-4" />
                </button>

                <div className="flex items-center gap-1 flex-wrap justify-center max-w-full">
                    {getPageNumbers().map((page, index) => {
                        if (page === '...') {
                            return (
                                <span key={`ellipsis-${index}`} className="px-1 sm:px-1.5 text-xs sm:text-sm text-foreground/40 select-none">
                                    ...
                                </span>
                            );
                        }

                        const pageNum = page;
                        const isActive = pageNum === currentPage;

                        return (
                            <button
                                key={pageNum}
                                type="button"
                                onClick={() => onPageChange(pageNum)}
                                className={`min-w-[32px] h-8 px-2 sm:min-w-[38px] sm:h-9 sm:px-2.5 rounded-lg text-xs sm:text-sm font-medium transition-all cursor-pointer tabular-nums ${
                                    isActive
                                        ? 'bg-primary-glow text-white shadow-lg shadow-primary-glow/20'
                                        : 'text-foreground/80 hover:text-foreground hover:bg-card-bg border border-card-border'
                                }`}
                            >
                                {pageNum}
                            </button>
                        );
                    })}
                </div>

                <button
                    type="button"
                    onClick={() => onPageChange(currentPage + 1)}
                    disabled={currentPage === totalPages}
                    aria-label="Next page"
                    title="Next page"
                    className="w-8 h-8 sm:w-9 sm:h-9 shrink-0 inline-flex items-center justify-center rounded-lg text-sm font-medium transition-all disabled:opacity-40 disabled:cursor-not-allowed hover:bg-card-bg border border-card-border text-foreground/80 hover:text-foreground cursor-pointer"
                >
                    <ChevronRight className="w-4 h-4" />
                </button>
            </div>
        </div>
    );
}
