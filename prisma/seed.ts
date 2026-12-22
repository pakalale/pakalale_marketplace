import "dotenv/config";
import { prisma } from "../src/lib/prisma";
import { LocationType, LocationStatus } from "@prisma/client";

async function main() {
  await prisma.platformConfig.upsert({
    where: { key: "default" },
    create: { key: "default", commissionRate: 0, serviceFeeFlat: 0, defaultLaunchLocationSlug: "cbd" },
    update: {},
  });

  // Seed Lusaka province
  const province = await prisma.location.upsert({
    where: { slug: "lusaka" },
    create: {
      name: "Lusaka",
      slug: "lusaka",
      description: "Lusaka Province",
      locationType: LocationType.Province,
      parentLocationId: null,
      province: "Lusaka",
      cluster: "",
      hierarchy: { country: "Zambia", province: "Lusaka", cluster: "", location: "" },
      status: LocationStatus.Active,
      launchedAt: new Date(),
      boundaries: { radiusKm: 350, boundsLabel: "Lusaka Province" },
      specialties: ["All Markets"],
      hours: "6:00 AM - 10:00 PM",
      contact: "+260 977 771111",
      latitude: -15.4167,
      longitude: 28.2833,
      shopCount: 0,
      userCount: 0,
      rating: 0,
    },
    update: {
      name: "Lusaka",
      slug: "lusaka",
      description: "Lusaka Province",
      locationType: LocationType.Province,
      parentLocationId: null,
      province: "Lusaka",
      cluster: "",
      hierarchy: { country: "Zambia", province: "Lusaka", cluster: "", location: "" },
      status: LocationStatus.Active,
      launchedAt: new Date(),
      boundaries: { radiusKm: 350, boundsLabel: "Lusaka Province" },
      specialties: ["All Markets"],
      hours: "6:00 AM - 10:00 PM",
      contact: "+260 977 771111",
      latitude: -15.4167,
      longitude: 28.2833,
      shopCount: 0,
      userCount: 0,
      rating: 0,
    },
  });

  // Seed CBD cluster under Lusaka
  const cluster = await prisma.location.upsert({
    where: { slug: "cbd" },
    create: {
      name: "CBD",
      slug: "cbd",
      description: "Lusaka Central Business District",
      locationType: LocationType.Cluster,
      parentLocationId: province.id,
      province: "Lusaka",
      cluster: "CBD",
      hierarchy: { country: "Zambia", province: "Lusaka", cluster: "CBD", location: "" },
      status: LocationStatus.Active,
      launchedAt: new Date(),
      boundaries: { radiusKm: 2, boundsLabel: "CBD Central Business District" },
      specialties: ["Retail, Services, Food"],
      hours: "6:00 AM - 10:00 PM",
      contact: "+260 977 771112",
      latitude: -15.4212,
      longitude: 28.2852,
      shopCount: 0,
      userCount: 0,
      rating: 0,
    },
    update: {
      name: "CBD",
      slug: "cbd",
      description: "Lusaka Central Business District",
      locationType: LocationType.Cluster,
      parentLocationId: province.id,
      province: "Lusaka",
      cluster: "CBD",
      hierarchy: { country: "Zambia", province: "Lusaka", cluster: "CBD", location: "" },
      status: LocationStatus.Active,
      launchedAt: new Date(),
      boundaries: { radiusKm: 2, boundsLabel: "CBD Central Business District" },
      specialties: ["Retail, Services, Food"],
      hours: "6:00 AM - 10:00 PM",
      contact: "+260 977 771112",
      latitude: -15.4212,
      longitude: 28.2852,
      shopCount: 0,
      userCount: 0,
      rating: 0,
    },
  });

  // Seed market locations under the CBD cluster.
  const cbdLocations = [
    { slug: "city-market", name: "City Market", description: "Main City Market in CBD", latitude: -15.4200, longitude: 28.2800, image: "/city market.jpeg" },
    { slug: "town-center", name: "Town Center", description: "Town Center area", latitude: -15.4180, longitude: 28.2820, image: "/town center.jpeg" },
    { slug: "kamwala", name: "Kamwala", description: "Kamwala Market area", latitude: -15.4250, longitude: 28.2880, image: "/kamwala.jpeg" },
    { slug: "comesa", name: "Comesa", description: "Comesa market location in the CBD cluster", image: "/comesa.jpeg" },
    { slug: "soweto-market", name: "Soweto Market", description: "Soweto Market area", latitude: -15.4300, longitude: 28.2900, image: "/soweto.webp" },
    { slug: "lima-tower", name: "Lima Tower", description: "Lima Tower area", latitude: -15.4150, longitude: 28.2850, image: "/lima tower.jpeg" },
  ];

  for (const loc of cbdLocations) {
    const data = {
      name: loc.name,
      slug: loc.slug,
      description: loc.description,
      locationType: LocationType.Area,
      parentLocationId: cluster.id,
      province: "Lusaka",
      cluster: "CBD",
      hierarchy: { country: "Zambia", province: "Lusaka", cluster: "CBD", location: loc.name },
      status: LocationStatus.Active,
      launchedAt: new Date(),
      boundaries: { radiusKm: 1, boundsLabel: loc.description },
      specialties: [],
      hours: "6:00 AM - 10:00 PM",
      contact: "+260 977 771113",
      ...(loc.latitude === undefined ? {} : { latitude: loc.latitude }),
      ...(loc.longitude === undefined ? {} : { longitude: loc.longitude }),
      image: loc.image ?? "",
      shopCount: 0,
      userCount: 0,
      rating: 0,
    };
    await prisma.location.upsert({
      where: { slug: loc.slug },
      create: data,
      update: data,
    });
  }

  console.log("Development reference locations are ready. Provision administrator accounts with npm run db:create-admin.");
}

main()
  .catch((error) => {
    console.error("Prisma seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });