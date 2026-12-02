import { motion } from "framer-motion";

import { cn } from "@/lib/utils";

const galleryItems = [
  {
    title: "Encontre seu especialista",
    description: "Conheça os profissionais cadastrados na plataforma.",
    alt: "Médica sorrindo em seu consultório",
    href: "#busca",
    image:
      "https://images.unsplash.com/photo-1559839734-2b71ea197ec2?auto=format&fit=crop&w=1400&q=85",
    layout: "sm:col-span-2 sm:row-span-2",
  },
  {
    title: "Cuidado perto de você",
    description: "Explore as clínicas e unidades disponíveis.",
    alt: "Profissional de saúde em ambiente clínico",
    href: "#unidades",
    image:
      "https://images.unsplash.com/photo-1584820927498-cfe5211fd8bf?auto=format&fit=crop&w=1200&q=85",
    layout: "sm:col-span-2",
  },
  {
    title: "Organize seus atendimentos",
    description: "Acompanhe sua jornada de cuidado.",
    alt: "Médico usando um tablet durante o atendimento",
    href: "#como-funciona",
    image:
      "https://images.unsplash.com/photo-1612349317150-e413f6a5b16d?auto=format&fit=crop&w=1000&q=85",
    layout: "",
  },
  {
    title: "Descubra possibilidades",
    description: "Consulte especialidades cadastradas.",
    alt: "Profissional de saúde em consulta",
    href: "#especialidades",
    image:
      "https://images.unsplash.com/photo-1538108149393-fbbd81895907?auto=format&fit=crop&w=1000&q=85",
    layout: "",
  },
] as const;

export function ClinicBentoGallery() {
  return (
    <section
      aria-labelledby="clinic-gallery-title"
      className="mx-auto max-w-7xl px-5 py-16 sm:px-8 lg:py-20"
    >
      <div className="mb-8 max-w-2xl">
        <p className="text-sm font-semibold text-[#2563EB]">
          Um cuidado mais próximo
        </p>
        <h2
          id="clinic-gallery-title"
          className="mt-2 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl"
        >
          Saúde conectada à sua rotina
        </h2>
        <p className="mt-3 leading-7 text-slate-600">
          Encontre profissionais e unidades e acompanhe seus atendimentos em um
          só lugar.
        </p>
      </div>
      <div className="grid auto-rows-[220px] grid-cols-1 gap-4 sm:grid-cols-4 sm:auto-rows-[190px]">
        {galleryItems.map(item => (
          <motion.a
            key={item.title}
            href={item.href}
            whileHover={{ y: -4 }}
            transition={{ duration: 0.25, ease: "easeOut" }}
            className={cn(
              "group relative isolate overflow-hidden rounded-3xl bg-slate-200 shadow-sm ring-1 ring-black/5 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#2563EB]/40",
              item.layout
            )}
          >
            <img
              src={item.image}
              alt={item.alt}
              loading="lazy"
              className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/15 to-transparent transition-colors duration-300 group-hover:from-slate-950/90"
            />
            <div className="absolute inset-x-0 bottom-0 p-5 text-white sm:p-6">
              <h3 className="text-xl font-semibold tracking-tight">
                {item.title}
              </h3>
              <p className="mt-1 max-w-md text-sm leading-6 text-white/80">
                {item.description}
              </p>
            </div>
          </motion.a>
        ))}
      </div>
    </section>
  );
}
